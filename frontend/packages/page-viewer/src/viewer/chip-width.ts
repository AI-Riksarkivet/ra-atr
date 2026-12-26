// From the workbench's `canvas/chip-width.ts` (PROVENANCE.md).
import { CHIP_PADDING_X } from '@ui-kit/core/chip';

/** The most a name chip is wide, in CSS pixels (`PageStage.svelte`: `max-w-40`), and its text's size. */
const CHIP_MAX_PX = 160;
export const CHIP_FONT_PX = 11;

let context: CanvasRenderingContext2D | null = null;

/** A name chip's width on screen for `text`, in CSS pixels: its text measured in the page's own font at the chip's
 *  size, as the chip (`@ui-kit/core`'s `ChipButton`, which has no border) draws it, with its padding each side. */
export function chipWidth(text: string): number {
	if (context === null) {
		context = document.createElement('canvas').getContext('2d');
		if (context === null) return CHIP_MAX_PX;
		context.font = `${CHIP_FONT_PX}px ${getComputedStyle(document.body).fontFamily}`;
	}
	return Math.min(CHIP_MAX_PX, Math.ceil(context.measureText(text).width) + 2 * CHIP_PADDING_X);
}
