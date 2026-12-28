/** The model server that reads for this one: which kind it is, which of its models reads, and what it says of a page. */
import type { Rect, Size } from '@ra-atr/document';
import {
	type BlockAnswer,
	boxToPixels,
	classOfOpen,
	endpointReader,
	type FoundBlock,
	protocolReader,
	readerAmong,
	type ReaderWord,
	servedAt,
	type ServedModel,
	sureOfLine,
} from '@ra-atr/reading';
import { pictures } from './pictures.ts';
import { Refusal } from './refusal.ts';
import { timed } from './telemetry.ts';
import type { ReadBlock, ReadPage, ReadWord } from './wire.ts';

export interface ModelServer {
	url: string;
	/** The name it serves the model under; unset: the one that seems meant for pages. */
	model?: string | undefined;
	/** What the model is asked instead of the usual words. A page reader of this project knows none but its own. */
	prompt?: string | undefined;
	key?: string | undefined;
}

interface Ask {
	/** What the picture is called. */
	id: string;
	size: Size;
	signal: AbortSignal;
	/** Called with how much has been written, where the server says it while it writes. */
	onwritten?: ((characters: number) => void) | undefined;
}

export interface PageReader {
	/** What it is called. */
	model: string;
	/** Which kind of server has it: one with the interface of OpenAI's, or one that speaks the model protocol. */
	kind: 'endpoint' | 'model-server';
	read(picture: Blob, ask: Ask): Promise<Pick<ReadPage, 'blocks' | 'isComplete' | 'spot'>>;
}

/** As exact as anybody needs it, and short on the wire. */
const hundredths = (value: number): number => Math.round(value * 100) / 100;

const whole = ({ x, y, w, h }: Rect): Rect => ({
	x: Math.round(x),
	y: Math.round(y),
	w: Math.max(1, Math.round(w)),
	h: Math.max(1, Math.round(h)),
});

function wordOf({ certainty, box, looked }: ReaderWord): ReadWord {
	const [x1, y1, x2, y2] = (box ?? []).map(Math.round) as [number, number, number, number];
	return {
		certainty: hundredths(certainty),
		...(box && { near: [x1, y1, x2 - x1, y2 - y1] }),
		...(looked && {
			looked: Array.from(looked.at, (value, i) =>
				i % 3 === 2 ? hundredths(value) : Math.round(value),
			),
		}),
	};
}

/** The blocks that a page reader wrote, one that it did not close at the end among them. */
export function blocksOf(
	{ blocks, words = [] }: Pick<BlockAnswer, 'blocks' | 'words'>,
	{ width, height }: Size,
): ReadBlock[] {
	const known = Map.groupBy(words, ({ block, line }) => `${block} ${line}`);
	return blocks.map(({ cls, box, lines }, i): ReadBlock => {
		const [x1, y1, x2, y2] = box ? boxToPixels(box, width, height) : [0, 0, 0, 0];
		return {
			kind: cls ?? classOfOpen(lines),
			box: box && whole({ x: x1, y: y1, w: x2 - x1, h: y2 - y1 }),
			lines: lines.map((text, j) => {
				const words = known.get(`${i} ${j}`);
				if (!words) return { text };
				const sure = sureOfLine(words.map(({ certainty }) => certainty));
				return { text, certainty: hundredths(sure), words: words.map(wordOf) };
			}),
		};
	});
}

/** The blocks that a line model found. */
export const foundBlocks = (found: readonly FoundBlock[]): ReadBlock[] =>
	found.map(({ rect, name, lines, whole: isWhole }) => ({
		name,
		box: whole(rect),
		lines: lines.map(({ text, confidence, bbox }) => ({
			text,
			certainty: hundredths(confidence),
			...(!isWhole && {
				box: whole(bbox),
				...(bbox.polygon && {
					polygon: bbox.polygon.flatMap(({ x, y }) => [Math.round(x), Math.round(y)]),
				}),
			}),
		})),
	}));

/** The model that was asked for, or the one that is most likely meant. */
function chosen(models: readonly ServedModel[], wanted: string | undefined): ServedModel {
	const found = models.find(({ name }) => name === wanted);
	if (found) return found;
	if (wanted) {
		const names = models.map(({ name }) => name).join(', ');
		throw new Refusal(
			`The model server has no model "${wanted}" (RA_ATR_MODEL). It has: ${names}.`,
		);
	}
	return readerAmong(models)!;
}

const lettersIn = (blocks: BlockAnswer['blocks']): number =>
	blocks.flatMap(({ lines }) => lines).reduce((sum, { length }) => sum + length, 0);

async function connect({ url, model: wanted, prompt, key }: ModelServer): Promise<PageReader> {
	const { kind, models } = await servedAt(url, key);
	const model = chosen(models, wanted);
	if (kind === 'protocol') {
		const reader = protocolReader({ url, key, model }, pictures);
		return {
			model: [model.title, model.version].filter(Boolean).join(' '),
			kind: 'model-server',
			read: async (picture, { id, signal }) => ({
				blocks: foundBlocks(await reader.read(picture, { id, signal })),
				isComplete: true,
			}),
		};
	}
	const { name, root } = model;
	const own = prompt === undefined ? undefined : { words: prompt };
	const reader = endpointReader({ url, key, name, root, prompt: own }, pictures);
	return {
		model: model.title,
		kind: 'endpoint',
		async read(picture, { size, signal, onwritten }) {
			const answer = await reader.read(picture, {
				signal,
				onWritten: (blocks) => onwritten?.(lettersIn(blocks)),
			});
			return {
				blocks: blocksOf(answer, size),
				isComplete: answer.finish === 'stop' && !answer.blocks.some(({ isOpen }) => isOpen),
				// One grid lies over the whole picture.
				spot: answer.words?.find(({ looked }) => looked)?.looked?.spot,
			};
		},
	};
}

/** The server's reader: found out when it is first needed, and again after a time that it could not be. */
export function readerOf(server: ModelServer | null): () => Promise<PageReader> {
	let reader: Promise<PageReader> | undefined;
	return async () => {
		if (!server)
			throw new Refusal(
				'There is no model server to read with. Whoever runs this MCP server sets RA_ATR_MODEL_SERVER to the address of one: https://ai-riksarkivet.github.io/ra-atr/getting-started/server/',
			);
		reader ??= timed('connect model server', () => connect(server));
		try {
			return await reader;
		} catch (error) {
			reader = undefined;
			throw error;
		}
	};
}
