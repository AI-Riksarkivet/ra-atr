/** A volume of the archive's, opened by whatever a person has of it. */
import { ArchiveError, findVolume, type ArchiveProblem } from '@ra-atr/reading';
import type { CatalogResult } from '#lib/api.ts';
import { t } from '#lib/i18n.svelte.ts';
import { note } from '#lib/log/note.ts';
import { library, type Volume } from './library.svelte.ts';
import { serverCopy } from './server-copy.svelte.ts';

/**
 * Open the volume that `text` names: a picture id, an address of the archive's, or a reference code. `page` is the
 * page the address was of. Rejects when there is no such volume or no answer; `whyNotOpened` says it in words.
 */
export async function openArchive(
	text: string,
	info?: CatalogResult,
): Promise<{ volume: Volume; page?: number }> {
	const began = performance.now();
	const say = (outcome: ArchiveProblem | 'opened' | 'failed', error?: unknown) => {
		const isAway = !['opened', 'unknown', 'none'].includes(outcome);
		const what = `A volume of the archive ${error ? 'could not be' : 'was'} opened`;
		const took = performance.now() - began;
		note(isAway ? 'warning' : 'info', 'archive.open', what, { facts: { outcome }, took, error });
	};
	const { volume: found, page } = await findVolume(text).catch((error: unknown) => {
		say(error instanceof ArchiveError ? error.problem : 'failed', error);
		throw error;
	});
	say('opened');
	const known = library.volume(found.id);
	const volume = library.addArchive(found, info);
	if (!known) void serverCopy.fill(volume);
	return { volume, page };
}

/** Whether it may go better the next time: not getting an answer says nothing about the volume. */
export const mayOpenLater = (error: unknown): boolean =>
	!(error instanceof ArchiveError) || !['unknown', 'none'].includes(error.problem);

/** Why `openArchive` gave up, and what a person can do about it. */
export const whyNotOpened = (error: unknown): string =>
	error instanceof ArchiveError
		? t(`archive.not.${error.problem}`, { name: error.asked })
		: (error as Error).message;
