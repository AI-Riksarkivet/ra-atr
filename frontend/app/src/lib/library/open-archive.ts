/** A volume of the archive's or of another library's, opened by whatever a person has of it. */
import {
	ArchiveError,
	findLibraryVolume,
	findVolume,
	isWebAddress,
	LibraryError,
	pageThumbUrl,
	pictureIdIn,
	smallAddress,
	type ArchiveProblem,
	type LibraryProblem,
} from '@ra-atr/reading';
import type { CatalogResult } from '#lib/api.ts';
import { getLocale, t } from '#lib/i18n.svelte.ts';
import { note } from '#lib/log/note.ts';
import { libraryId } from './library-id.ts';
import { library, type Volume } from './library.svelte.ts';
import { THUMB_HEIGHT } from './pictures.ts';
import { serverCopy } from './server-copy.svelte.ts';

type Outcome = ArchiveProblem | LibraryProblem | 'opened' | 'failed';

/** Whether it is the address of a manifest: Riksarkivet's volumes have an id in theirs, by which more is known. */
function isOfLibrary(text: string): boolean {
	if (!isWebAddress(text) || !URL.canParse(text.trim())) return false;
	const isRiksarkivet = /(?:^|\.)riksarkivet\.se$/.test(new URL(text.trim()).hostname);
	return !isRiksarkivet || !pictureIdIn(text);
}

/** A volume that is there to be opened. Nothing of its pictures has been fetched. */
export interface FoundVolume {
	readonly title: string;
	/** Which one it is of those with that title: its reference code and its years. */
	readonly about?: string;
	/** Whose server it is on: `iiif.bodleian.ox.ac.uk`. */
	readonly host?: string;
	readonly pages: readonly {
		readonly number: number;
		/** What the library calls it. */
		readonly label?: string;
		/** Where its small picture is. */
		readonly thumb: string;
	}[];
	/** The page that the address was of. */
	readonly page?: number;
	/** Whether some of its pages may be opened without the others. */
	readonly mayBePart: boolean;
	/** The pages of it that are open already. */
	readonly here: ReadonlySet<number>;
	/** Open these pages of it, or all; those of an earlier time stay. */
	readonly open: (numbers?: ReadonlySet<number>) => Volume;
}

const numbersOf = (volume?: Volume): Set<number> =>
	new Set(volume?.pages.map(({ pageNumber }) => pageNumber));

/** The volume with these pages alone, or with all. */
const withOnly = <V extends { pages: readonly { number: number }[] }>(
	volume: V,
	numbers?: ReadonlySet<number>,
): V =>
	numbers ? { ...volume, pages: volume.pages.filter(({ number }) => numbers.has(number)) } : volume;

/**
 * Find the volume that `text` names: a picture id, an address of the archive's, a reference code, or the address of a
 * library's IIIF manifest. Rejects when there is no such volume or no answer; `whyNotOpened` says it in words.
 */
export async function findToOpen(text: string, info?: CatalogResult): Promise<FoundVolume> {
	const began = performance.now();
	const say = (outcome: Outcome, error?: unknown) => {
		const isAway = !['opened', 'unknown', 'unclear', 'none', 'notManifest'].includes(outcome);
		const what = `A volume of the archive ${error ? 'could not be' : 'was'} opened`;
		const took = performance.now() - began;
		note(isAway ? 'warning' : 'info', 'archive.open', what, { facts: { outcome }, took, error });
	};
	const giveUp = (error: unknown): never => {
		const isKnown = error instanceof ArchiveError || error instanceof LibraryError;
		say(isKnown ? error.problem : 'failed', error);
		throw error;
	};
	if (isOfLibrary(text)) {
		const found = await findLibraryVolume(text, getLocale()).catch(giveUp);
		say('opened');
		return {
			title: found.title,
			host: new URL(found.address).hostname,
			pages: found.pages.map((page) => ({ ...page, thumb: smallAddress(page, THUMB_HEIGHT) })),
			mayBePart: true,
			here: numbersOf(library.volume(libraryId(found.address))),
			open: (numbers) => library.addLibrary(withOnly(found, numbers)),
		};
	}
	const { volume: found, page } = await findVolume(text).catch(giveUp);
	say('opened');
	return {
		title: found.title,
		about: [found.reference, found.date].filter(Boolean).join(' · ') || undefined,
		pages: found.pages.map(({ number }) => ({
			number,
			thumb: pageThumbUrl(found.id, number, THUMB_HEIGHT),
		})),
		page,
		// The server's copy is of a volume as a whole: what is not open here would be missing there.
		mayBePart: !serverCopy.on,
		here: numbersOf(library.volume(found.id)),
		open(numbers) {
			const before = library.volume(found.id)?.pages.length;
			const volume = library.addArchive(withOnly(found, numbers), info);
			if (volume.pages.length !== before) void serverCopy.fill(volume);
			return volume;
		},
	};
}

/** Whether the volume may have pages where it is from that are not open here. */
export const mayGrow = ({ kind }: Volume): boolean =>
	kind === 'library' || (kind === 'archive' && !serverCopy.on);

/** Find an open volume once more, for the pages of it that are not open yet. */
export const findMore = ({ id, origin }: Volume): Promise<FoundVolume> =>
	findToOpen(origin?.address ?? id);

/** Open the whole volume that `text` names. `page` is the page that the address was of. */
export async function openArchive(
	text: string,
	info?: CatalogResult,
): Promise<{ volume: Volume; page?: number }> {
	const { open, page } = await findToOpen(text, info);
	return { volume: open(), page };
}

/** Whether it may go better the next time: not getting an answer says nothing about the volume. */
export const mayOpenLater = (error: unknown): boolean =>
	error instanceof LibraryError
		? error.problem === 'away'
		: !(error instanceof ArchiveError) || !['unknown', 'unclear', 'none'].includes(error.problem);

/** Why `openArchive` gave up, and what a person can do about it. */
export const whyNotOpened = (error: unknown): string => {
	if (error instanceof LibraryError) return t(`library.not.${error.problem}`, { host: error.host });
	return error instanceof ArchiveError
		? t(`archive.not.${error.problem}`, { name: error.asked })
		: (error as Error).message;
};
