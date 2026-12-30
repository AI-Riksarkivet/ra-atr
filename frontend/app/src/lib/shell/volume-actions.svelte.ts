/** What a menu asks to do with a volume. The dialogs that ask back stand once, in the app's frame. */
import type { Volume } from '#lib/library/library.svelte.ts';

export type VolumeAction =
	| 'rename'
	| 'addPages'
	| 'import'
	| 'accuracy'
	| 'export'
	| 'tags'
	| 'remove';

class VolumeActions {
	/** Kept when its dialog closes, which still shows it on the way out. */
	volume = $state.raw<Volume | null>(null);
	asking = $state<VolumeAction | null>(null);

	ask(what: VolumeAction, volume: Volume): void {
		this.volume = volume;
		this.asking = what;
	}

	done(): void {
		this.asking = null;
	}
}

export const volumeActions = new VolumeActions();
