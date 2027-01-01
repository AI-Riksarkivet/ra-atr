<script lang="ts">
	// The writing of two pages that lie open, the history of Ivan the Terrible that comes with the app, that drifts
	// downwards without an end behind what lies on it. It is cheap: the browser draws the writing once and then only
	// moves it, on the graphics card where there is one, and then in every frame (`animate-drift`), and nothing over it
	// is drawn again. It stands still for whoever has asked for less motion.
	import { onMount } from 'svelte';
	import type { ClassValue } from 'svelte/elements';
	import { drawsOnCard, findCard } from '#lib/ui/draws-on-card.ts';
	import spread from './spread.webp';

	/** Faint, for something is read in front of it. */
	const FAINT = 'text-ink/26';

	let isSmooth = $state(drawsOnCard());
	onMount(() => void findCard().then(() => (isSmooth = drawsOnCard())));

	let { class: className = FAINT }: { /** Its colour, too: `text-…`. */ class?: ClassValue } =
		$props();

	/** The picture's size. Its last lines go on in its first ones. */
	const [WIDE, HIGH] = [1500, 948];
	/** So many fill a high window, and one more that comes in from above. */
	const TIMES = 3;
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
		<!-- Only its shape is taken from the picture, and the colour from the page. -->
		<div
			class="w-full bg-current mask-size-[100%_auto] mask-repeat-y"
			style:aspect-ratio="{WIDE} / {HIGH * TIMES}"
			style:mask-image="url({spread})"
		></div>
	</div>
	<!-- The writing thins out towards the window's edges. What lies there is painted over it once, and the writing moves
	behind it: a mask on the writing itself would be worked out anew in every frame. -->
	<div class="ink-fade absolute inset-0"></div>
</div>
