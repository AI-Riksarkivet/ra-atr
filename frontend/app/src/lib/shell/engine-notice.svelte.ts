/** When there is something to say of what reads, beside a volume's pages. `EngineNotice.svelte` says it. */
import { engine } from '#lib/engine/engine.svelte.ts';
import { reading } from '#lib/engine/reading.svelte.ts';
import { opened } from '#lib/opened.ts';
import { notesNow } from '#lib/workspace/notes-now.svelte.ts';
import { isOfReading } from '#lib/workspace/read-notes.ts';

class EngineNotice {
	/** What it is about: the same for as long as it lasts, and something else the next time. Null where all is well. */
	readonly about = $derived.by(() => {
		if (engine.told === 'loading' || engine.told === 'asking') return engine.told;
		if (engine.told === 'away') return engine.absence;
		if (engine.told === 'failed') return engine.failure;
		return reading.picturesAway;
	});
	/** It is about the pictures of the archive, and what reads is well. */
	readonly isOfPictures = $derived(this.about !== null && this.about === reading.picturesAway);
	/** The person has closed it. The next one is open. */
	#isClosed = $derived.by(() => {
		void this.about;
		return false;
	});

	get isShown(): boolean {
		const { volume, page } = opened;
		if (!volume || !this.about || this.#isClosed) return false;
		if (this.isOfPictures && volume.kind !== 'archive') return false;
		// A page without a text says it in the place of that.
		return !page || page.groups.length > 0 || !notesNow(page).some(isOfReading);
	}

	close(): void {
		this.#isClosed = true;
	}
}

export const engineNotice = new EngineNotice();
