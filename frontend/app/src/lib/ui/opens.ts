/** How a panel opens and closes: shortly, from the side that it belongs to. */
import { cubicOut } from 'svelte/easing';
import { slide, type TransitionConfig } from 'svelte/transition';
import { isLessMotion } from './less-motion.ts';

const DURATION = 160;
const timing = () => ({ duration: isLessMotion() ? 0 : DURATION, easing: cubicOut });

/** Between a bar and what is beneath it, which moves down for it. */
export const opensDown = (panel: Element): TransitionConfig => slide(panel, timing());

/**
 * At the left edge. It is moved and not made wider: what stands beside it would be laid out anew in every frame, which a
 * gallery of a thousand pages is not quick enough for.
 */
export const opensAside = (_panel: Element): TransitionConfig => ({
	...timing(),
	css: (_, left) => `transform: translateX(${left * -100}%)`,
});
