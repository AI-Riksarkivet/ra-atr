/**
 * The keys of the shared viewers, as tables their handlers ask and the sheet of shortcuts lists
 * (`#lib/shell/shortcuts.svelte.ts`): the image stage's, where its holder has it take keys, and the time strip's.
 */
import type { Shortcut } from '#lib/shell/shortcuts.svelte.ts';

export const STAGE_KEYS = {
	pan: {
		press: ['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown'],
		does: 'Move over a picture larger than its frame; Shift faster',
	},
	zoomIn: { press: ['+', '='], does: 'Zoom in' },
	zoomOut: { press: ['-', '_'], does: 'Zoom out' },
	fit: { press: ['0'], does: 'Fit the picture' },
	actual: { press: ['1'], does: 'Show it at its own size' },
} as const satisfies Record<string, Shortcut>;

export const STRIP_KEYS = {
	zoomIn: { press: ['+', '='], does: 'Zoom in on the time line' },
	zoomOut: { press: ['-', '_'], does: 'Zoom out of the time line' },
	whole: { press: ['0'], does: 'Show the whole recording' },
} as const satisfies Record<string, Shortcut>;

/** What the wheel does over the time strip, for the note over a group that lists its keys. */
export const STRIP_WHEEL = 'Over the time line the wheel scrolls in time, and with Ctrl it zooms.';
