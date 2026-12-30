/**
 * How a thing answers that something was done with it: once, shortly, where the person is looking. Nothing runs between
 * two answers, and whoever has asked for less motion gets none.
 */
import { untrack } from 'svelte';
import type { Attachment } from 'svelte/attachments';
import { isLessMotion } from './less-motion.ts';

function play(element: Element, frames: Keyframe[], duration: number): void {
	if (isLessMotion()) return;
	element.animate(frames, { duration, easing: 'ease-out' });
}

const DONE = 'color-mix(in oklab, var(--success) 28%, transparent)';

/**
 * Does `answer` when what `state` gives has become something else, and it is something: as the element is made only where
 * it `isNew`.
 */
const when =
	(state: () => unknown, answer: (element: Element) => void, isNew = () => false): Attachment =>
	(element) => {
		let [isMade, before]: [boolean, unknown] = [untrack(isNew), undefined];
		$effect(() => {
			const now = state();
			if (isMade && now && now !== before) answer(element);
			[isMade, before] = [true, now];
		});
	};

/** What stands in it was changed, or seen to. */
export const lightsUp = (state: () => unknown): Attachment =>
	when(state, (element) =>
		play(element, [{ backgroundColor: DONE }, { backgroundColor: DONE, offset: 0.25 }, {}], 700),
	);

/** The same is shown in another way now. */
export const turnsSoftly = (state: () => unknown): Attachment =>
	when(state, (element) => play(element, [{ opacity: 0, translate: '0 0.375rem' }, {}], 200));

/** There is something in it now: that comes in softly. */
export const comesSoftly = (isThere: () => boolean, isNew: () => boolean): Attachment =>
	when(isThere, (element) => play(element, [{ opacity: 0 }, {}], 260), isNew);

/** The word that was searched for: here it is. */
export const isHere: Attachment = (element) =>
	play(
		element,
		[
			{ backgroundColor: 'var(--highlight)' },
			{ backgroundColor: 'var(--highlight)', offset: 0.45 },
			{},
		],
		1100,
	);

/** The button that was pressed nods: what it does cannot be seen, such as copying. */
export function nod(): void {
	const icon = document.activeElement?.closest('button')?.querySelector('svg');
	if (icon) play(icon, [{}, { scale: 1.35, color: 'var(--success)' }, {}], 360);
}
