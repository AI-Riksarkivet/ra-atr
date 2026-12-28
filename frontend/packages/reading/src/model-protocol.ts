/**
 * The model protocol of Riksarkivet's workbench, version 1, as this app speaks it: a server says what each of its models
 * reads and gives, and answers one page with the shapes that the model finds there, each with its text and a score. What
 * works behind a model's name is the server's affair: a layout model, a line detector and a line reader, one after the
 * other, are one model here.
 *
 * https://github.com/AI-Riksarkivet/workbench/blob/main/docs/model-protocol.md
 */
import {
	boundsOf,
	centredIn,
	readingOrder,
	type BBox,
	type Point,
	type Rect,
} from '@ra-atr/document';
import { apiRoot, askModel, base64, EndpointError, knock } from './asking.ts';
import type { Pictures } from './pictures.ts';
import { Silence } from './silence.ts';
import { textLines } from './text.ts';

/** A model that a server offers. */
export interface ServedModel {
	/** What an ask names it by. */
	name: string;
	/** The repository or the folder that the server has it from, where it says that. */
	root?: string;
	/** What a person is shown. */
	title: string;
	version?: string;
	/** Whether it can be asked for a part of the page. */
	takesBox: boolean;
}

interface Listed extends Record<'reads' | 'prompts' | 'returns', string[] | undefined> {
	name: string;
	version: string;
	title?: string;
}

/** The shapes that say where something is on a page. */
const PLACES = ['bbox', 'polygon'];

/** The models of a listing (`GET /v1/models`) that find something on a picture; null for a listing of another kind. */
export function servedModels(listing: unknown): ServedModel[] | null {
	const { protocol, models } = (listing ?? {}) as { protocol?: unknown; models?: Listed[] };
	if (protocol !== '1' || !Array.isArray(models)) return null;
	return models
		.filter(
			({ reads, returns }) =>
				reads?.includes('image') && returns?.some((shape) => PLACES.includes(shape)),
		)
		.map(({ name, title, version, prompts }) => ({
			name,
			title: title || name,
			version,
			takesBox: prompts?.includes('box') ?? false,
		}));
}

/** One shape of an answer. */
interface Proposal {
	shape_type: string;
	x?: number;
	y?: number;
	width?: number;
	height?: number;
	/** x0, y0, x1, y1, … */
	polygon?: number[];
	label?: string;
	text?: string;
	score: number;
}

export interface FoundLine {
	bbox: BBox;
	text: string;
	confidence: number;
}

/** A region of the page as a model found it, or the lines that lie in none. */
export interface FoundBlock {
	rect: Rect;
	/** The class of the region, and how sure the model is of it. */
	name?: string;
	lines: FoundLine[];
	/** Its text came in one piece: `lines` have no places of their own, and stand at the region's. */
	whole?: boolean;
}

interface Shape extends FoundLine {
	label: string;
}

function shapeOf({ shape_type, polygon: flat = [], ...at }: Proposal): Shape | null {
	if (!PLACES.includes(shape_type)) return null;
	const polygon: Point[] = [];
	for (let i = 0; i + 1 < flat.length; i += 2) polygon.push({ x: flat[i]!, y: flat[i + 1]! });
	const { x = 0, y = 0, width: w = 0, height: h = 0, label = '', text = '', score } = at;
	const rect = boundsOf(polygon.map((point) => ({ ...point, w: 0, h: 0 }))) ?? { x, y, w, h };
	return {
		bbox: { ...rect, confidence: score, ...(polygon.length > 2 && { polygon }) },
		label,
		text: text.trim(),
		confidence: score,
	};
}

const area = ({ w, h }: Rect) => w * h;

/** The answer as blocks in reading order: the protocol gives its shapes flat, and in no order. */
export function blocksOf(proposals: readonly Proposal[], within?: Rect): FoundBlock[] {
	const shapes = proposals
		.flatMap((proposal) => shapeOf(proposal) ?? [])
		.filter(({ bbox }) => !within || centredIn(bbox, within));
	const isLine = ({ text }: Shape) => text !== '' && !text.includes('\n');
	const lines = shapes.filter(isLine);
	// The smallest first: a line belongs to the innermost region around it.
	const regions = shapes
		.filter((shape) => !isLine(shape))
		.sort((a, b) => area(a.bbox) - area(b.bbox))
		.map((shape) => ({ shape, lines: [] as Shape[] }));
	const loose: Shape[] = [];
	for (const line of lines)
		(regions.find(({ shape }) => centredIn(line.bbox, shape.bbox))?.lines ?? loose).push(line);

	const blocks = regions.map(({ shape: { bbox, label, text, confidence }, lines }): FoundBlock => {
		const { x, y, w, h } = bbox;
		const name = label && `${label} (${Math.round(confidence * 100)}%)`;
		const block = { rect: { x, y, w, h }, ...(name && { name }) };
		if (lines.length > 0 || !text) return { ...block, lines: inOrder(lines) };
		const whole = textLines(text, label).map(({ text }) => ({ bbox, text, confidence }));
		return { ...block, lines: whole, whole: true };
	});
	const rect = boundsOf(loose.map(({ bbox }) => bbox));
	if (rect) blocks.push({ rect, lines: inOrder(loose) });
	return readingOrder(blocks.map((block) => block.rect)).map((i) => blocks[i]!);
}

const inOrder = (lines: readonly Shape[]): FoundLine[] =>
	readingOrder(lines.map(({ bbox }) => bbox)).map((i) => {
		const { bbox, text, confidence } = lines[i]!;
		return { bbox, text, confidence };
	});

/** The largest picture an ask may carry, in bytes. */
const MAX_PICTURE = 16 * 2 ** 20;
const READABLE = ['image/jpeg', 'image/png', 'image/webp'];

export interface ProtocolReader extends ServedModel {
	/** What it finds on the picture, or in one box of it. `id` is this app's own name for the page. */
	read(picture: Blob, ask: { id: string; box?: Rect; signal: AbortSignal }): Promise<FoundBlock[]>;
}

/** A model of the server at `address`, ready to be asked. */
export function protocolReader(
	{
		url,
		key,
		model,
		onbusy,
	}: {
		url: string;
		key?: string;
		model: ServedModel;
		/** Called for each question that the server is too busy for (true), and when that is over (false). */
		onbusy?: (isBusy: boolean) => void;
	},
	{ smaller, upright }: Pictures,
): ProtocolReader {
	const root = apiRoot(url);
	const silence = new Silence(knock(root, key));
	return {
		...model,
		async read(picture, { id, box, signal }) {
			// Large scans, and kinds of picture that a server may not know, go as a JPEG of the same size.
			const fits = picture.size <= MAX_PICTURE && READABLE.includes(picture.type);
			const sent = fits
				? await upright(picture)
				: (await smaller(picture, Infinity, { quality: 0.92 })).picture;
			const prompts = box &&
				model.takesBox && { box: { x: box.x, y: box.y, width: box.w, height: box.h } };
			const asked = {
				model: model.name,
				item: { id, content: { kind: 'image', mime: sent.type, data: await base64(sent) } },
				...(prompts && { prompts }),
			};
			let answer: { proposals?: Proposal[] } | null | undefined;
			// It comes whole.
			const how = { key, signal, silence, onbusy };
			for await (const whole of askModel(`${root}/proposals`, asked, how))
				answer = whole as typeof answer;
			if (!Array.isArray(answer?.proposals)) throw new EndpointError('answer', 'no proposals');
			return blocksOf(answer.proposals, box);
		},
	};
}
