/** Imports transcriptions that people or other programs have made, and tells the person what became of them. */
import { toast } from '@ui-kit/core/toast';
import { amountOf, listOf, partOf } from '#lib/amounts.ts';
import { t } from '#lib/i18n.svelte.ts';
import { library, type OpenedFile, type Volume } from '#lib/library/library.svelte.ts';
import { note } from '#lib/log/note.ts';
import { opened } from '#lib/opened.ts';
import { numberOf } from '#lib/scans/pages.ts';
import { volumeActions } from '#lib/shell/volume-actions.svelte.ts';
import { whileOpening } from '#lib/shell/while-opening.ts';
import type { ImageDocument } from '#lib/types.ts';
import type { Dropped } from '#lib/ui/drop-zone/index.ts';
import { tellChange } from '#lib/workspace/change-notice.svelte.ts';
import { comparing } from '#lib/workspace/comparing.svelte.ts';
import { matchTexts, type FoundText, type Match } from './match.ts';
import {
	scansIn,
	takeTexts,
	textsIn,
	type Taken,
	type TextsFound,
	type VolumeScan,
} from './take.ts';

type Files = Pick<Dropped, 'files' | 'paths'>;

/** Nothing came of the files. Its message says to the person why. */
export class ImportError extends Error {}

/** Where the texts are now. */
export interface Imported {
	volume: Volume;
	page?: ImageDocument;
}

interface Places {
	volume?: Volume;
	matches: Match<Pick<VolumeScan, 'page'>>[];
	/** Those that are of no page. */
	others: FoundText[];
}

/** So many files, or the only one by its name. */
const called = ({ files }: Files): string =>
	files.length === 1 ? files[0].name : amountOf('add.files', files.length);

const namesOf = (texts: readonly FoundText[]): string[] => [
	...new Set(texts.map(({ file }) => file)),
];

/** The volume that most of the texts are of, the last one that was opened first. */
function likeliest(texts: readonly FoundText[]): Volume | undefined {
	const counted = library.volumes.map((volume) => ({
		volume,
		count: matchTexts(texts, scansIn(volume)).matches.length,
	}));
	const [best] = counted.toReversed().toSorted((a, b) => b.count - a.count);
	return best?.count > 0 ? best.volume : undefined;
}

/** The volume whose dialog asks for transcriptions, wherever in the window they are dropped then. */
const askedFor = (): Volume | null =>
	volumeActions.asking === 'import' ? volumeActions.volume : null;

/** Which pages the texts go to: those that they are named after, in the volume that is meant. */
function placesFor(texts: readonly FoundText[], page?: ImageDocument): Places {
	const [only] = texts;
	const onto = (page: ImageDocument): Places => ({
		volume: library.volumeOf(page),
		matches: [{ scan: { page }, texts: [[{ ...only, side: page.part?.side }]] }],
		others: [],
	});
	if (page && texts.length === 1) return onto(page);
	const asked = askedFor();
	const volume = asked ?? (page && library.volumeOf(page)) ?? opened.volume ?? likeliest(texts);
	const found = matchTexts(texts, volume ? scansIn(volume) : []);
	// Dropped on a page that is open, it is meant for that one.
	const open = asked ? undefined : opened.page;
	return found.matches.length === 0 && texts.length === 1 && open
		? onto(open)
		: { volume, ...found };
}

/**
 * Import transcriptions to pages that are here already: a single one to the page that it is asked for, whatever its file
 * is called, and others to the volume that is meant, by their names. Gives that volume, and the page if it is only one;
 * rejects with an `ImportError` where none of them could be used.
 */
export async function importFiles(files: Files, page?: ImageDocument): Promise<Imported> {
	const { found, places, taken } = await whileOpening(called(files), async (say) => {
		const found = await textsIn(files);
		const places = placesFor(found.texts, page);
		return {
			found,
			places,
			taken: await takeTexts(places.matches, { onscan: count(say, places) }),
		};
	});
	const { volume, others } = places;
	const all = [...taken.texts, ...taken.versions];
	if (all.length === 0 && taken.same.length === 0)
		throw new ImportError(whyNone(files, found, others));
	if (askedFor()) volumeActions.done();
	noteTaken(files, all);
	const [first, ...more] = new Set([...all, ...taken.same]);
	if (all.length === 0)
		toast(amountOf('imported.same', more.length + 1, { page: numberOf(first) }));
	else tellTaken(taken, found.texts);
	tellOthers(others, found.damaged);
	return { volume: volume!, page: more.length === 0 ? first : undefined };
}

/** A volume that was just opened. */
export interface NewVolume {
	volume: Volume;
	/** The files that it was made of, and where they lay. */
	files?: readonly OpenedFile[];
	paths?: Dropped['paths'];
}

/** The texts that came with the files of new volumes, on their pages. */
export async function importWith(found: TextsFound, volumes: readonly NewVolume[]): Promise<void> {
	const scans = volumes.flatMap(({ volume, files, paths }) => scansIn(volume, files, paths));
	const { matches, others } = matchTexts(found.texts, scans);
	const { texts, versions } = await whileOpening(amountOf('add.files', matches.length), (say) =>
		takeTexts(matches, { isChange: false, onscan: count(say, { matches }) }),
	);
	const all = new Set([...texts, ...versions]);
	const total = volumes.reduce((sum, { volume }) => sum + volume.pages.length, 0);
	if (all.size > 0) toast.success(t('imported.pages', { pages: partOf('pages', all.size, total) }));
	tellOthers(others, found.damaged);
}

const count =
	(say: (how: string) => void, { matches: { length: total } }: Pick<Places, 'matches'>) =>
	(n: number): void => {
		if (total > 1) say(t('n.of', { n, total }));
	};

function noteTaken({ files }: Files, pages: readonly ImageDocument[]): void {
	note('info', 'files.open', 'Transcriptions were imported', {
		facts: { outcome: 'imported', files: files.length, pages: pages.length },
	});
}

/** What was done, with the way back. A text beside that of the page that is open is shown so. */
function tellTaken({ texts, versions, same, undo }: Taken, [{ file }]: readonly FoundText[]): void {
	const all = [...texts, ...versions];
	const [page] = all;
	if (all.length === 1 && page === opened.page) {
		if (texts.length > 0) return tellChange(page, t('imported.text', { file }));
		comparing.with(page, library.versionsOf(page)[0]);
		return tellChange(page, t('imported.version', { file }));
	}
	const pages = new Set(all).size;
	const beside = new Set(versions).size;
	const isOne = pages === 1;
	const title = isOne
		? t('imported.page', { n: numberOf(page) })
		: t('imported.pages', { pages: amountOf('pages', pages) });
	const how = [
		beside > 0 && (isOne ? t('imported.beside.it') : amountOf('imported.beside', beside)),
		same.length > 0 && amountOf('imported.also', same.length),
	];
	const back = { label: t('undo'), onClick: undo };
	const volume = library.volumeOf(page);
	toast.success(title, {
		description: how.filter(Boolean).join(' ') || undefined,
		// Beside what a model has read, they can tell how much of that is wrong.
		...(beside > 0 && volume
			? {
					action: { label: t('accuracy'), onClick: () => volumeActions.ask('accuracy', volume) },
					cancel: back,
				}
			: { action: back }),
	});
}

function tellOthers(others: readonly FoundText[], damaged: readonly string[]): void {
	const names = namesOf(others);
	if (names.length > 0)
		toast.warning(amountOf('import.others', names.length, { names: listOf(names) }));
	if (damaged.length > 0)
		toast.warning(amountOf('import.damaged', damaged.length, { names: listOf(damaged) }));
}

function whyNone(files: Files, { damaged }: TextsFound, others: readonly FoundText[]): string {
	const names = namesOf(others);
	if (names.length > 0) return amountOf('import.others', names.length, { names: listOf(names) });
	if (damaged.length > 0)
		return amountOf('import.damaged', damaged.length, { names: listOf(damaged) });
	return amountOf('import.blank', files.files.length, { name: files.files[0].name });
}
