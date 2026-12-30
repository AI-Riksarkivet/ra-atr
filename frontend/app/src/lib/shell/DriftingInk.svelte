<script module lang="ts">
	import { graphics } from '#lib/webgpu.ts';

	/** Asked once. A browser that does not say is taken to have none. */
	let card: Promise<boolean> | undefined;
	const hasCard = (): Promise<boolean> =>
		(card ??= graphics().then((found) => typeof found !== 'string'));
</script>

<script lang="ts">
	// Two lines of the letter that comes with the app, again and again, that drift downwards behind what lies on
	// them. It is cheap: the browser draws the lines once and then only moves them, on the graphics card where there is
	// one, and then in every frame (`animate-drift`), and nothing over them is drawn again. They stand still for whoever has asked for less motion.
	import { onMount } from 'svelte';
	import type { ClassValue } from 'svelte/elements';
	import ink from './handwriting.svg';

	let { class: className }: { /** Its colour, too: `text-…`. */ class?: ClassValue } = $props();

	/** So many fill the highest window, and one more that comes in from above. */
	const TIMES = 15;

	let isSmooth = $state(false);
	onMount(async () => (isSmooth = await hasCard()));
</script>

<div
	aria-hidden="true"
	class={['pointer-events-none absolute inset-0 overflow-hidden print:hidden', className]}
	data-drifting
>
	<div
		class="motion-safe:animate-drift w-full min-w-[80rem]"
		style:--drift-pace={isSmooth ? 'linear' : undefined}
	>
		{#each { length: TIMES }, i (i)}
			<!-- To the right they go on, half a turn lower: so the lines do not stand in a grid. -->
			<svg class="block w-full" viewBox="0 0 4150 508" fill="currentColor"
				><use href="{ink}#ink" /><use href="{ink}#ink" x="2700" y="-254" /><use
					href="{ink}#ink"
					x="2700"
					y="254"
				/></svg
			>
		{/each}
	</div>
</div>
