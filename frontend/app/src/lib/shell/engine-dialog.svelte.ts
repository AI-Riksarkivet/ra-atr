/** The choice of what reads, in a dialog: the header opens it, and whoever has a page that another model is to read. */
import type { ImageDocument } from '#lib/types.ts';

class EngineDialog {
	open = $state(false);
	/** The page that a person wants read with what they choose; null where they only choose. */
	page = $state.raw<ImageDocument | null>(null);

	show(page: ImageDocument | null = null): void {
		this.page = page;
		this.open = true;
	}
}

export const engineDialog = new EngineDialog();
