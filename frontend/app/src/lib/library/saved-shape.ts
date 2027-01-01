/**
 * What the app works with, made out of what stands in a file. The file may be damaged, or somebody may have changed it: a
 * page that lacks something would break the window each time it is shown, and one with something more could have its
 * picture come from anywhere. Every field of the types has its rule here, or this does not compile.
 */
import {
	tagKind,
	type About,
	type BBox,
	type Line,
	type LineGroup,
	type LineWord,
	type Part,
	type Point,
	type Rect,
	type Size,
	type Tag,
} from '@ra-atr/document';
import { pictureIdIn, webAddress, type Finding, type OwnPrompt } from '@ra-atr/reading';
import type { CatalogResult } from '#lib/api.ts';
import { count, flag, list, maybe, number, one, refuse, shape, text, type As } from '#lib/as.ts';
import type { Failure, Trouble } from '#lib/engine/failure.ts';
import type { Made, PageRead, TextVersion } from '#lib/types.ts';
import type { Content } from './content.ts';
import { EXAMPLES_ID } from './examples.ts';
import { libraryId } from './library-id.ts';
import type { KeptPage, KeptScan, KeptVolume, Origin } from './shelf.ts';

const point = shape<Point>({ x: number, y: number });
const rect = shape<Rect>({ x: number, y: number, w: number, h: number });
const size = shape<Size>({ width: number, height: number });

const part = shape<Part>({
	rect,
	turn: one(0, 90, 180, 270),
	scan: size,
	side: maybe(one('left', 'right')),
	outline: maybe(list(point)),
});

const word = shape<LineWord>({
	text,
	bbox: rect,
	certainty: maybe(number),
	looked: maybe(
		shape({
			spot: (value) => {
				const [w, h] = list(number)(value);
				return [number(w), number(h)] as [number, number];
			},
			at: (value) => Float32Array.from(list(number)(value)),
		}),
	),
	others: maybe(list(text)),
});

const tag = shape<Tag>({
	// It stands in names of elements and attributes of the files that are written.
	kind: (value) => tagKind(text(value)) ?? refuse(),
	from: count,
	to: count,
});

const line = shape<Line>({
	id: count,
	bbox: shape<BBox>({
		x: number,
		y: number,
		w: number,
		h: number,
		confidence: number,
		polygon: maybe(list(point)),
		baseline: maybe(list(point)),
	}),
	text,
	confidence: number,
	complete: flag,
	failed: maybe(text),
	edited: maybe(flag),
	read: maybe(text),
	partly: maybe((value) => (value === 'listed' ? value : flag(value))),
	takenFrom: maybe(text),
	checked: maybe(flag),
	reshaped: maybe(flag),
	words: maybe(list(word)),
	placed: maybe(flag),
	stale: maybe(flag),
	tags: maybe(list(tag)),
});

const group = shape<LineGroup>({
	id: text,
	name: text,
	lineIds: list(count),
	collapsed: flag,
	regionId: maybe(text),
	rect: maybe(rect),
	reader: maybe(flag),
	blockClass: maybe(text),
	kindByHand: maybe(flag),
	readId: maybe(text),
	model: maybe(text),
	drawn: maybe(flag),
	reshaped: maybe(flag),
});

/** Those that the interface has words for. */
const TROUBLES: Readonly<Record<Trouble, true>> = {
	address: true,
	insecure: true,
	framed: true,
	barred: true,
	unreachable: true,
	closed: true,
	key: true,
	busy: true,
	answer: true,
	claudeKey: true,
	claudeAway: true,
	graphics: true,
	memory: true,
	unfit: true,
	broken: true,
	network: true,
};

const failure = shape<Failure>({
	// One that this version has no words for is shown in the program's own.
	trouble: (value) => (Object.hasOwn(TROUBLES, String(value)) ? (value as Trouble) : undefined),
	detail: text,
});

const prompt = shape<OwnPrompt>({ words: maybe(text), asRegions: maybe(one(true)) });

const read = shape<PageRead>({
	id: text,
	rect,
	whole: flag,
	status: one('reading', 'done', 'incomplete', 'stopped', 'error'),
	failure: maybe(failure),
	fitSide: maybe(number),
	scaledTo: maybe(number),
	gained: maybe(number),
	astray: maybe(flag),
	requestedSide: maybe(number),
	asTable: maybe(flag),
	model: maybe(text),
	prompt: maybe(prompt),
	groupIds: list(text),
	open: maybe(text),
});

const finding = shape<Finding>({
	kind: one('two', 'account', 'across', 'loose', 'one', 'card'),
	opening: number,
	fold: number,
	turns: list(one(0, 90, 180, 270)),
	empty: maybe(list(flag)),
});

const made = shape<Made>({
	at: number,
	file: maybe(text),
	inPdf: maybe(one(true)),
	inArchive: maybe(one(true)),
});

const version = shape<TextVersion>({
	// It is part of a file's name.
	id: (value) => (/^[\w-]{1,40}$/.test(text(value)) ? text(value) : refuse()),
	part: maybe(part),
	made: maybe(made),
	models: list(text),
	prompts: maybe(list(prompt)),
	lines: count,
	seen: count,
});

const content = {
	imageSize: maybe(size),
	part: maybe(part),
	groups: list(group),
	groupCounter: count,
	lines: list(line),
	lineCounter: count,
	reads: maybe(list(read)),
	readCounter: maybe(count),
	failure: maybe(failure),
	nothingFound: maybe(flag),
	made: maybe(made),
	arrangedByHand: maybe(flag),
};

const about = shape<About>({ title: maybe(text), date: maybe(text), reference: maybe(text) });

const kept = {
	...content,
	volumeId: text,
	pageNumber: count,
	name: text,
	source: maybe(text),
	about: maybe(about),
	finding: maybe(finding),
	mayHoldText: maybe(one(true)),
	versions: maybe(list(version)),
};

const isSet = (ids: readonly unknown[]): boolean => new Set(ids).size === ids.length;

/** Its regions have lines that are there, each once. */
function isWhole({ groups, lines, lineCounter }: Content): boolean {
	const ids = lines.map(({ id }) => id);
	const used = groups.flatMap(({ lineIds }) => lineIds);
	const there = new Set(ids);
	return (
		isSet(ids) &&
		isSet(used) &&
		isSet(groups.map(({ id }) => id)) &&
		used.every((id) => there.has(id)) &&
		ids.every((id) => id < lineCounter)
	);
}

const page: As<KeptPage> = (value) => {
	const page = shape<KeptPage>(kept)(value);
	return isWhole(page) && isSet((page.versions ?? []).map(({ id }) => id)) ? page : refuse();
};

/** What stands in a version. */
export const asText: As<Content> = (value) => {
	const text = shape<Content>(content)(value);
	return isWhole(text) ? text : refuse();
};

export const asScan: As<KeptScan> = (value) => {
	const { right } = shape<{ right?: KeptPage }>({ right: maybe(page) })(value);
	return { ...page(value), ...(right && { right }) };
};

const info = shape<CatalogResult>({
	reference_code: text,
	archive_code: text,
	fonds_title: text,
	fonds_description: text,
	creator: text,
	series_title: text,
	volume_id: text,
	date_text: text,
	description: text,
});

/** Whether a volume of each kind can have that id. It stands in addresses, and in those of the archive's pictures. */
const CAN_BE: Readonly<Record<KeptVolume['kind'], (volume: KeptVolume) => boolean>> = {
	files: ({ id }) => /^files-\w{1,20}$/.test(id),
	archive: ({ id }) => pictureIdIn(id)?.id === id,
	library: ({ id, origin }) => !!origin && id === libraryId(origin.address),
	examples: ({ id }) => id === EXAMPLES_ID,
};

/** Of the web, and over https: a file says where to fetch from, and must not lead into the person's own network. */
const address: As<string> = (value) =>
	typeof value === 'string' && webAddress(value) === value ? value : refuse();

const origin = shape<Origin>({
	address,
	rights: maybe(address),
	credit: maybe(text),
	pictures: list(
		shape<Origin['pictures'][number]>({
			number: count,
			label: maybe(text),
			image: address,
			service: maybe(address),
			largest: maybe(one('full', 'max')),
		}),
	),
});

export const asVolume: As<KeptVolume> = (value) => {
	const volume = shape<KeptVolume>({
		id: text,
		title: text,
		kind: one('files', 'archive', 'library', 'examples'),
		origin: maybe(origin),
		reference: maybe(text),
		date: maybe(text),
		info: maybe(info),
		addedAt: number,
		pages: list(shape<KeptVolume['pages'][number]>({ number: count, size: maybe(size) })),
		documents: maybe(list(shape({ first: count, pages: count }))),
	})(value);
	const isOne = CAN_BE[volume.kind](volume);
	return isOne && isSet(volume.pages.map((scan) => scan.number)) ? volume : refuse();
};
