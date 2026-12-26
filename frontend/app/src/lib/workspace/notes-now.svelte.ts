import { engine } from '#lib/engine/engine.svelte.ts';
import { reading } from '#lib/engine/reading.svelte.ts';
import { library } from '#lib/library/library.svelte.ts';
import type { ImageDocument } from '#lib/types.ts';
import { notesOn, type Note } from './read-notes.ts';

/** What there is to say of the page's reading as it is now. */
export const notesNow = (page: ImageDocument): Note[] =>
	notesOn(page, {
		status: reading.statusOf(page),
		setback: reading.setbackOf(page),
		phase: engine.told,
		picturesAway: reading.picturesAway !== null && library.volumeOf(page)?.kind === 'archive',
	});
