/**
 * How a thing answers that something was done with it: once, shortly, where the person is looking. Nothing runs between
 * two answers, and whoever has asked for less motion gets none.
 */
import type { Attachment } from 'svelte/attachments';

function play(element: Element, frames: Keyframe[], duration: number): void {
	if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
	element.animate(frames, { duration, easing: 'ease-out' });
}

const DONE = 'color-mix(in oklab, var(--success) 28%, transparent)';

/** Lights up when what `state` gives has become something else, and it is something: not as it is made. */
export const lightsUp =
	(state: () => string | false): Attachment =>
	(element) => {
		let before: string | false | undefined;
		$effect(() => {
			const now = state();
			if (before !== undefined && now && now !== before)
				play(
					element,
					[{ backgroundColor: DONE }, { backgroundColor: DONE, offset: 0.25 }, {}],
					700,
				);
			before = now;
		});
	};

/** The button that was pressed nods: what it does cannot be seen, such as copying. */
export function nod(): void {
	const icon = document.activeElement?.closest('button')?.querySelector('svg');
	if (icon) play(icon, [{}, { scale: 1.35, color: 'var(--success)' }, {}], 360);
}
