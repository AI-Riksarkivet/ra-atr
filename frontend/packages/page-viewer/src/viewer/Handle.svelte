<script lang="ts">
	// A line across a picture, or down it, that is moved with the pointer or, once it has the focus, with the arrow keys.
	import type { Snippet } from 'svelte';
	import type { ClassValue } from 'svelte/elements';

	let {
		label,
		at,
		across,
		place = null,
		skew = 0,
		says,
		class: className,
		onpointerdown,
		onclick,
		onstep,
		onstepped,
		children,
	}: {
		label: string;
		/** Where it is on the picture, 0 to 1. */
		at: number;
		/** It moves from left to right; else from top to bottom. */
		across: boolean;
		/** Where it stands in the element that it is in, 0 to 1; null: at `at`. */
		place?: number | null;
		/** How far it leans, in degrees: with its lower end to the right. */
		skew?: number;
		/** Where it is, in words. */
		says: (percent: number) => string;
		class?: ClassValue;
		onpointerdown: (e: PointerEvent & { currentTarget: HTMLElement }) => void;
		onclick?: (e: MouseEvent) => void;
		/** An arrow key was pressed, for so many steps. */
		onstep: (by: number) => void;
		/** The arrow key is let go of. */
		onstepped?: () => void;
		/** What is seen of it. */
		children: Snippet;
	} = $props();

	/** So many steps with Shift. */
	const LEAP = 10;

	const percent = $derived(Math.round(at * 1000) / 10);
	const stand = $derived(`${100 * (place ?? at)}%`);
	const [less, more] = $derived(across ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown']);
</script>

<div
	role="slider"
	tabindex="0"
	class={[
		'focus-visible:ring-ring pointer-events-auto absolute touch-none rounded-xs outline-none focus-visible:ring-2',
		className,
	]}
	style:left={across ? stand : undefined}
	style:top={across ? undefined : stand}
	style:transform={skew ? `skewX(${skew}deg)` : undefined}
	aria-label={label}
	aria-orientation={across ? 'horizontal' : 'vertical'}
	aria-valuemin={0}
	aria-valuemax={100}
	aria-valuenow={percent}
	aria-valuetext={says(percent)}
	{onpointerdown}
	{onclick}
	onkeydown={(e) => {
		if (e.key !== less && e.key !== more) return;
		e.preventDefault();
		onstep((e.key === more ? 1 : -1) * (e.shiftKey ? LEAP : 1));
	}}
	onkeyup={(e) => (e.key === less || e.key === more) && onstepped?.()}
	onblur={() => onstepped?.()}
>
	{@render children()}
</div>
