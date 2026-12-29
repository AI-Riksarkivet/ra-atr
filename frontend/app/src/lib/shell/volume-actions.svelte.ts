/** What a menu asks to do with a volume. The dialogs that ask back stand once, in the app's frame. */
import type { Volume } from '#lib/library/library.svelte.ts';

export type VolumeAction =
	| 'rename'
	| 'import'
	| 'accuracy'
	| 'export'
	| 'tags'
	| 'replace'
	| 'remove';

class VolumeActions {
	/** Kept when its dialog closes, which still shows it on the way out. */
	volume = $state.raw<Volume | null>(null);
	asking = $state<VolumeAction | null>(null);

	/** What was searched for in it, and is to be replaced. */
	sought = $state('');

	ask(what: Exclude<VolumeAction, 'replace'>, volume: Volume): void {
		this.volume = volume;
		this.asking = what;
	}

	replace(sought: string, volume: Volume): void {
		this.volume = volume;
		this.sought = sought;
		this.asking = 'replace';
	}

	done(): void {
		this.asking = null;
	}
}

export const volumeActions = new VolumeActions();
