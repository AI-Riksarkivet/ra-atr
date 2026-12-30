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

/** What was done cannot be seen, such as copying: the icon of the button that was pressed turns into a tick for a moment. */
export function ticks(): void {
	const icon = document.activeElement?.closest('button')?.querySelector('svg');
	if (!icon || isLessMotion() || icon.querySelector('[data-tick]')) return;
	const timing = { duration: 1400, easing: 'ease-out' };
	for (const part of icon.children)
		part.animate([{ opacity: 0 }, { opacity: 0, offset: 0.88 }, {}], timing);
	const tick = document.createElementNS('http://www.w3.org/2000/svg', 'path');
	for (const [name, value] of Object.entries({
		d: 'M4 12l5 5L20 6',
		pathLength: '1',
		'data-tick': '',
	}))
		tick.setAttribute(name, value);
	tick.style.strokeDasharray = '1';
	icon.append(tick);
	const drawn = tick.animate(
		[
			{ strokeDashoffset: 1, stroke: 'var(--success)' },
			{ strokeDashoffset: 0, offset: 0.15 },
			{ strokeDashoffset: 0, opacity: 1, offset: 0.8 },
			{ strokeDashoffset: 0, opacity: 0, stroke: 'var(--success)' },
		],
		timing,
	);
	drawn.onfinish = drawn.oncancel = () => tick.remove();
}
