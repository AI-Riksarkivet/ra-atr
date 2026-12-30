/**
 * Every way for the person to have something read, with what is asked before it: where more of the text would give way
 * than they expect, and where a model has to be downloaded first.
 */
import { isTable, isWorkedOn, standInColumns } from '@ra-atr/document';
import { amountOf, megabytes } from '#lib/amounts.ts';
import { engine } from '#lib/engine/engine.svelte.ts';
import { keptOf } from '#lib/engine/engines.ts';
import { paceInWords, verdictInWords } from '#lib/engine/fit-in-words.ts';
import { reading } from '#lib/engine/reading.svelte.ts';
import { frameOf, givingWay } from '#lib/engine/regions.ts';
import { getLocale, t } from '#lib/i18n.svelte.ts';
import { ask } from '#lib/shell/question.svelte.ts';
import type { ImageDocument, Line, LineGroup, PageRead, Rect } from '#lib/types.ts';

/** The size of the download that reading would begin with, for what a button says; null where it needs none. */
export function downloadFirst(): string | null {
	const { model, fit, phase, kept, begun } = engine;
	const isHere = !model || fit?.on === null || kept.has(model.id) || begun.has(model.id);
	return phase !== 'off' || isHere ? null : megabytes(model.megabytes, getLocale());
}

/**
 * A download is begun when the person has said so, and knows by then how the model will do here. One that broke off goes
 * on: they have said it.
 */
async function mayDownload(): Promise<boolean> {
	const { model, phase } = engine;
	if (phase !== 'off' || !model) return true;
	const kept = await keptOf(model.id);
	if (kept === 'all' || kept === 'some') return true;
	const { fit, computer } = engine;
	// That it does not run at all is told in place of the text.
	if (fit?.on === null) return true;
	const verdict = fit?.why ?? fit?.on;
	const warning =
		computer && verdict && verdict !== 'card'
			? `${verdictInWords(verdict, computer)}. ${paceInWords(model, computer) ?? ''}`.trim()
			: '';
	const what = kept === 'former' ? 'download.new' : 'download';
	const yes = await ask({
		title: t(`${what}.title`, { name: model.name[getLocale()] }),
		body: [t(`${what}.body`, { size: megabytes(model.megabytes, getLocale()) }), warning]
			.filter(Boolean)
			.join('\n\n'),
		yes: t('download.yes'),
	});
	if (yes && warning) engine.answer(true);
	return yes;
}

/** `lines`: those that a new reading takes away; `body`: what is said of so many that a person has worked on. */
async function mayReplace(
	lines: readonly Line[],
	body: 'again.body' | 'again.pages.body' = 'again.body',
): Promise<boolean> {
	const { length: n } = lines.filter(isWorkedOn);
	return (
		n === 0 ||
		(await ask({ title: t('again.title'), body: amountOf(body, n), yes: t('read.again') }))
	);
}

/**
 * Read a page, or read it again; `whole`: also what of it was not read before. Nothing is asked of the text that is
 * there: it is one of the page's versions then, which is said when the page is read.
 */
export async function readPage(page: ImageDocument, whole = false): Promise<void> {
	if (await mayDownload()) reading.readPage(page, whole);
}

/**
 * Whether the model that reads can be asked to say where on the page its text stands: a model on a person's server that
 * the app does not know. One that it knows has a form of its own.
 */
export const canGiveRegions = (): boolean => !!engine.asked && !engine.asked.usual.isKnown;

/** Read a page again with the regions of its text, which the model is asked for from now on. */
export async function readByRegions(page: ImageDocument): Promise<void> {
	engine.askForRegions(true);
	await readPage(page);
}

/** Read a page, or the region of it, that was too large for the graphics card, at the size that fits. */
export async function readSmaller(page: ImageDocument, read: PageRead): Promise<void> {
	const lines = read.whole ? [] : givingWay(page, read.rect).lines;
	if ((await mayReplace(lines)) && (await mayDownload())) reading.readSmaller(page, read);
}

/**
 * Read pages after what waits, of a volume or `picked` in it; false: the person thought better of it. Each keeps its
 * former text, but to have it on many pages again is a long way.
 */
export async function readPages(pages: readonly ImageDocument[], picked = false): Promise<boolean> {
	const lines = pages.flatMap(({ lines }) => lines);
	const may = (await mayReplace(lines, 'again.pages.body')) && (await mayDownload());
	if (may) reading.readPages(pages, picked);
	return may;
}

/** What a button says that has the volume read, or the rest of it. */
export function volumeLabel(pages: readonly ImageDocument[]): string {
	const { length: n } = reading.unread(pages);
	if (n === pages.length) return t('read.volume', { n });
	return amountOf(reading.readIn(pages) > 0 ? 'read.rest' : 'read.some', n);
}

/** Read a line again in its box as that is now. */
export async function readLine(page: ImageDocument, line: Line): Promise<void> {
	if ((await mayReplace([line])) && (await mayDownload())) reading.readLine(page, line);
}

/** Whether a region can be read as the table that it is not yet: a page reader can be told that it is one. */
export const canBeTable = (group: LineGroup): boolean =>
	engine.gives === 'blocks' && !!group.rect && !isTable(group);

/**
 * The model wrote the region as lines, and they stand beside each other as a table's cells do: this is said, for a
 * person has to choose it. Not where they have said what the region is, or have worked on its lines.
 */
export function mayBeTable(page: ImageDocument, group: LineGroup): boolean {
	if (!group.reader || group.kindByHand || !canBeTable(group)) return false;
	const ids = new Set(group.lineIds);
	const lines = page.lines.filter(({ id }) => ids.has(id));
	return !lines.some(isWorkedOn) && standInColumns(lines);
}

/** Read a region of a page, in place of the lines that are in it. `asTable`: the person says that it is a table. */
export async function readRegion(
	page: ImageDocument,
	rect: Rect,
	asTable?: boolean,
): Promise<void> {
	const { lines, whole } = givingWay(page, rect);
	const n = whole?.lineIds.length;
	const may = n
		? ask({
				title: t('again.whole.title', { lines: amountOf('lines', n) }),
				body: t('again.whole.body', { lines: amountOf('lines', n) }),
				yes: t('again.whole.yes'),
			})
		: mayReplace(lines);
	if ((await may) && (await mayDownload())) reading.readRegion(page, rect, asTable);
}

/** Read a region again that is on the page. */
export async function readBlock(
	page: ImageDocument,
	group: LineGroup,
	asTable?: boolean,
): Promise<void> {
	const frame = frameOf(page, group);
	if (frame) await readRegion(page, { ...frame }, asTable);
}
