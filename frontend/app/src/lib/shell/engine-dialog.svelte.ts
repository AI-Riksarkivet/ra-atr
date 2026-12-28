/**
 * The choice of what reads, in a dialog: the header opens it, and whoever has a page that is to be read by another model,
 * or by the same one with another prompt.
 */
import { engine } from '#lib/engine/engine.svelte.ts';
import { isAsReadBy } from '#lib/engine/page-status.ts';
import { reading } from '#lib/engine/reading.svelte.ts';
import type { ImageDocument } from '#lib/types.ts';

class EngineDialog {
	open = $state(false);
	/** The page that a person wants read with what they choose; null where they only choose. */
	page = $state.raw<ImageDocument | null>(null);
	/** Only the prompt is to be changed, of the model that reads now. */
	isOfPrompt = $state(false);
	/** What is chosen has read the page already, and would most likely only say the same again. */
	readonly isRepeat = $derived.by(
		() => !!this.page && isAsReadBy(this.page, engine.recordName, engine.asked?.own),
	);
	/**
	 * Whether the page can be read with what is chosen. No server may be connected yet, and a model may not run on this
	 * computer. A model that has read it is no choice, but its prompt may be: what earlier versions of this app had read
	 * does not say what was asked.
	 */
	readonly canRead = $derived.by(() => {
		const canStart = engine.phase === 'ready' || (!!engine.model && engine.fit?.on !== null);
		const isNew = this.isOfPrompt || !this.isRepeat;
		return !!this.page && !reading.isAsked(this.page) && isNew && canStart;
	});

	show(page: ImageDocument | null = null): void {
		this.page = page;
		this.isOfPrompt = false;
		this.open = true;
	}

	/** For a page that the same model is to read with another prompt. */
	showPrompt(page: ImageDocument): void {
		this.show(page);
		this.isOfPrompt = true;
	}
}

export const engineDialog = new EngineDialog();
