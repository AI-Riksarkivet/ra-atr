/** A volume of the archive's or of another library's, opened by whatever a person has of it. */
import {
	ArchiveError,
	findLibraryVolume,
	findVolume,
	isWebAddress,
	LibraryError,
	pictureIdIn,
	type ArchiveProblem,
	type LibraryProblem,
} from '@ra-atr/reading';
import type { CatalogResult } from '#lib/api.ts';
import { getLocale, t } from '#lib/i18n.svelte.ts';
import { note } from '#lib/log/note.ts';
import { library, type Volume } from './library.svelte.ts';
import { serverCopy } from './server-copy.svelte.ts';

type Outcome = ArchiveProblem | LibraryProblem | 'opened' | 'failed';

/** Whether it is the address of a manifest: Riksarkivet's volumes have an id in theirs, by which more is known. */
function isOfLibrary(text: string): boolean {
	if (!isWebAddress(text) || !URL.canParse(text.trim())) return false;
	const isRiksarkivet = /(?:^|\.)riksarkivet\.se$/.test(new URL(text.trim()).hostname);
	return !isRiksarkivet || !pictureIdIn(text);
}

/**
 * Open the volume that `text` names: a picture id, an address of the archive's, a reference code, or the address of a
 * library's IIIF manifest. `page` is the page the address was of. Rejects when there is no such volume or no answer; `whyNotOpened` says it in words.
 */
export async function openArchive(
	text: string,
	info?: CatalogResult,
): Promise<{ volume: Volume; page?: number }> {
	const began = performance.now();
	const say = (outcome: Outcome, error?: unknown) => {
		const isAway = !['opened', 'unknown', 'none', 'notManifest'].includes(outcome);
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
		return { volume: library.addLibrary(found) };
	}
	const { volume: found, page } = await findVolume(text).catch(giveUp);
	say('opened');
	const known = library.volume(found.id);
	const volume = library.addArchive(found, info);
	if (!known) void serverCopy.fill(volume);
	return { volume, page };
}

/** Whether it may go better the next time: not getting an answer says nothing about the volume. */
export const mayOpenLater = (error: unknown): boolean =>
	error instanceof LibraryError
		? error.problem === 'away'
		: !(error instanceof ArchiveError) || !['unknown', 'none'].includes(error.problem);

/** Why `openArchive` gave up, and what a person can do about it. */
export const whyNotOpened = (error: unknown): string => {
	if (error instanceof LibraryError) return t(`library.not.${error.problem}`, { host: error.host });
	return error instanceof ArchiveError
		? t(`archive.not.${error.problem}`, { name: error.asked })
		: (error as Error).message;
};
