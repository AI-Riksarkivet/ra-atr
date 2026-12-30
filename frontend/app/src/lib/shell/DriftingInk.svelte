<script lang="ts">
	// Two lines of the letter that comes with the app, again and again, that drift slowly downwards behind what lies on
	// them. It is cheap: the browser draws the lines once and then only moves them, on the graphics card where there is
	// one (`animate-drift`), and nothing over them is drawn again. They stand still for whoever has asked for less motion.
	import type { ClassValue } from 'svelte/elements';
	import ink from './handwriting.svg';

	let { class: className }: { /** Its colour, too: `text-…`. */ class?: ClassValue } = $props();

	/** So many fill the highest window, and one more that comes in from above. */
	const TIMES = 9;
</script>

<div
	aria-hidden="true"
	class={['pointer-events-none absolute inset-0 overflow-hidden print:hidden', className]}
	data-drifting
>
	<div class="motion-safe:animate-drift w-full min-w-[80rem]">
		{#each { length: TIMES }, i (i)}
			<svg class="block w-full" viewBox="0 0 2592 508" fill="currentColor"
				><use href="{ink}#ink" /></svg
			>
		{/each}
	</div>
</div>
