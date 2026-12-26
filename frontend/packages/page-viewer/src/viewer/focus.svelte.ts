import type { CellRef, Focus, WordRef } from './marks.ts';
import type { PageTarget } from './page-marks.ts';

/**
 * What the person points at and has chosen on the open page. The stage and the text beside it both write it and both
 * draw it, so a line pointed at in one is lit in the other.
 */
export class PageFocus implements Focus {
	hoveredGroup = $state<string | null>(null);
	hoveredLine = $state<number | null>(null);
	hoveredCell = $state.raw<CellRef | null>(null);
	hoveredWord = $state.raw<WordRef | null>(null);
	chosenGroup = $state<string | null>(null);
	chosenLine = $state<number | null>(null);
	chosenCell = $state.raw<CellRef | null>(null);
	chosenWord = $state.raw<WordRef | null>(null);

	/** The pointer is over `hit`, or over nothing. The block is lit only where no line of it is under the pointer. */
	point(hit: PageTarget | null): void {
		this.hoveredGroup = hit !== null && hit.line === null ? hit.group : null;
		this.hoveredLine = hit?.line ?? null;
		// The pointer moves often: what it is still over is not told again.
		const { hoveredCell, hoveredWord } = this;
		const { cell = null, word = null } = hit ?? {};
		if (hoveredCell?.line !== cell?.line || hoveredCell?.cell !== cell?.cell)
			this.hoveredCell = cell;
		if (hoveredWord?.line !== word?.line || hoveredWord?.word !== word?.word)
			this.hoveredWord = word;
	}

	/** Choose `hit`: its line where it has one, with its cell and its word, else its block; nothing lets go of what was. */
	choose(hit: PageTarget | null): void {
		this.chosenLine = hit?.line ?? null;
		this.chosenCell = hit?.cell ?? null;
		this.chosenWord = hit?.word ?? null;
		this.chosenGroup = hit !== null && hit.line === null ? hit.group : null;
	}

	clear(): void {
		this.point(null);
		this.choose(null);
	}
}
