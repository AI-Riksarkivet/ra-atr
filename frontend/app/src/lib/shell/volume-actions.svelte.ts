/** What a menu asks to do with a volume. The dialogs that ask back stand once, in the app's frame. */
import type { Volume } from '#lib/library/library.svelte.ts';

class VolumeActions {
	/** Kept when its dialog closes, which still shows it on the way out. */
	volume = $state.raw<Volume | null>(null);
	asking = $state<'rename' | 'export' | 'remove' | null>(null);

	ask(what: 'rename' | 'export' | 'remove', volume: Volume): void {
		this.volume = volume;
		this.asking = what;
	}

	done(): void {
		this.asking = null;
	}
}

export const volumeActions = new VolumeActions();
