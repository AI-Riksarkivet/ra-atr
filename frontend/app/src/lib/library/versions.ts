/**
 * The other texts of a page (`TextVersion`), by the text that stands in each: which of a scan's are a page's, and how one
 * stands on it, since the scan may have been made into other pages after it was read.
 */
import { asRead, isSamePart, isWorkedOn, partSize, wholeOf, type Part } from '@ra-atr/document';
import { titleOf, type OwnPrompt } from '@ra-atr/reading';
import { moveText } from '#lib/scans/move-text.ts';
import type { ImageDocument, Line, TextVersion } from '#lib/types.ts';
import { linesInOrder, type Content } from './content.ts';
import { plain } from './plain.ts';

const modelsIn = ({ groups }: Content): string[] => [
	...new Set(groups.flatMap(({ model }) => model ?? [])),
];

/** A person has written all of it: no model has read it, and it is from no file. */
export const isByHand = ({ made, models }: Pick<TextVersion, 'made' | 'models'>): boolean =>
	!!made && made.file === undefined && models.length === 0;

/** As text without a sign that `Origin` is put together with: JSON writes these in letters. */
const inText = ({ words, asRegions }: OwnPrompt): string => JSON.stringify({ words, asRegions });

/**
 * What a person had them asked for what stands there; with `{}` last where only a part of it was not asked as usual. Of
 * tables that were read as one it says nothing: they are asked for in words of their own.
 */
function promptsIn({ groups, reads = [] }: Content): OwnPrompt[] {
	const there = new Set(groups.map(({ readId }) => readId));
	const all = new Map(
		reads.flatMap(({ id, asTable, prompt = {} }) =>
			there.has(id) && !asTable ? [[inText(prompt), prompt]] : [],
		),
	);
	if (all.size === 1 && all.has(inText({}))) return [];
	return [...all].toSorted(([one], [other]) => (one < other ? -1 : 1)).map(([, prompt]) => prompt);
}

/** What is known of a text, as of the ones that are kept as versions. */
export function aboutText(text: Content): Omit<TextVersion, 'id'> {
	const prompts = promptsIn(text);
	return {
		...(text.part && { part: text.part }),
		...(text.made && { made: text.made }),
		models: modelsIn(text),
		...(prompts.length > 0 && { prompts }),
		lines: text.lines.length,
		// Also where only words of the person's list were replaced: it is not all as the model read it.
		seen: text.lines.filter((line) => line.edited || isWorkedOn(line)).length,
	};
}
export const versionOf = (text: Content, id: string): TextVersion => ({ id, ...aboutText(text) });

/**
 * Where the text of a page is from: the models that have read it, each in a line, and what a person had them asked, each
 * thing behind an `ASKED`; or `FROM_FILES`, `FROM_PDF` or `FROM_ARCHIVE`. A model is told by what it is called: it is the same one in the
 * browser and on a server.
 */
export type Origin = string;
const ASKED = '\v';
export const FROM_FILES: Origin = '\n';
/** The text that a PDF had of its own. */
export const FROM_PDF: Origin = '\f';
/** The text that Riksarkivet had of its own. */
export const FROM_ARCHIVE: Origin = '\r';
/** What texts of several pages have in common: the same models, asked the same; or that they were loaded. */
export const originOf = ({
	made,
	models,
	prompts = [],
}: Pick<TextVersion, 'made' | 'models' | 'prompts'>): Origin =>
	made?.file === undefined
		? [models.map(titleOf).join('\n'), ...prompts.map(inText)].join(ASKED)
		: made.inPdf
			? FROM_PDF
			: made.inArchive
				? FROM_ARCHIVE
				: FROM_FILES;

/** What has read the texts of an origin that is no file. */
export function readersOf(origin: Origin): { models: string[]; prompts: OwnPrompt[] } {
	const [models, ...prompts] = origin.split(ASKED);
	return {
		models: models.split('\n').filter(Boolean),
		prompts: prompts.map((prompt) => JSON.parse(prompt) as OwnPrompt),
	};
}

/** Any text of a page: the one that stands on it as well, and each as the models had read it. */
export interface AnyText extends TextVersion {
	/** Without what a person has changed in it since. */
	isAsRead?: true;
}
const HERE = '';
const READ = 'read:';

/** The one that stands on the page. */
export const textHere = (page: ImageDocument): AnyText => ({ id: HERE, ...aboutText(page) });
export const isHere = ({ id }: AnyText): boolean => id === HERE;
export const asReadOf = (text: AnyText): AnyText =>
	text.isAsRead ? text : { ...text, id: READ + text.id, seen: 0, isAsRead: true };
/** The text whose reading this is, by its id; its own where it is none. */
export const idOfWhole = ({ id, isAsRead }: AnyText): string =>
	isAsRead ? id.slice(READ.length) : id;

/** A person has changed what a model had read there: the two are not the same. */
export const isCorrected = (text: Content): boolean =>
	modelsIn(text).length > 0 && text.lines.some(({ edited }) => edited);

/** So much is known of it without its lines: a person has seen to some of them, and may have changed these. */
export const isWorkedOnSince = ({ models, seen }: TextVersion): boolean =>
	models.length > 0 && seen > 0;

/**
 * The text as the models had read it. A line that a person has added is not in it; one that they have taken away since is
 * gone, and nobody knows of it any more.
 */
export function readIn(text: Content): Content {
	let next = text.lineCounter;
	const rows = new Map(
		text.lines.map((line): [number, Line[]] => {
			if (!line.edited) return [line.id, [line]];
			// Of a row that they made of two each is a line again.
			const parts = asRead(line).split('\n').filter(Boolean);
			const { bbox, confidence, complete } = line;
			return [
				line.id,
				parts.map((text, i) => ({
					id: i === 0 ? line.id : next++,
					bbox,
					confidence,
					complete,
					text,
				})),
			];
		}),
	);
	return {
		...text,
		groups: text.groups.map((group) => ({
			...group,
			lineIds: group.lineIds.flatMap((id) => rows.get(id)?.map(({ id }) => id) ?? []),
		})),
		lines: [...rows.values()].flat(),
		lineCounter: next,
	};
}

/** So much of a page a text is of that is one of the page's. That of one half of an opening is none of the whole. */
const COVERS = 2 / 3;

/** Whether a text of that part of the scan is one of the page's. */
export function isOn(part: Part | undefined, page: Pick<ImageDocument, 'part'>): boolean {
	if (!part || isSamePart(part, page.part)) return true;
	const [a, b] = [part.rect, (page.part ?? wholeOf(part.scan)).rect];
	const width = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
	const height = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
	return Math.max(0, width) * Math.max(0, height) >= COVERS * b.w * b.h;
}

/** The text as it is on the page: without the lines that stand on another one now. */
export function textOn(
	text: Content,
	page: Pick<ImageDocument, 'part' | 'imageSize' | 'arrangedByHand'>,
): Content {
	const { part, imageSize, arrangedByHand } = page;
	const own = plain({ part, imageSize, arrangedByHand });
	const scan = (text.part ?? own.part)?.scan;
	// Both are of the scan as it is, or of the same part of it.
	if (!scan || isSamePart(text.part, own.part))
		return { ...text, ...own, imageSize: own.imageSize ?? text.imageSize };
	const to = own.part ?? wholeOf(scan);
	const [moved] = moveText([{ ...text, part: text.part ?? wholeOf(scan) }], [to]);
	return { ...text, ...moved, ...own, imageSize: partSize(to) };
}

/** Whether the same models say the same again, as they do of the same picture when they are asked the same. */
export function isSameAgain(...both: [one: Content, other: Content]): boolean {
	const [one, other] = both.map((text) =>
		JSON.stringify([
			modelsIn(text),
			promptsIn(text).map(inText),
			linesInOrder(text).map(({ text, read, partly, tags }) => [
				partly === 'listed' ? read : text,
				tags ?? [],
			]),
			// What nothing is written in, as a picture.
			text.groups.filter(({ lineIds }) => lineIds.length === 0).length,
		]),
	);
	return one === other;
}
