<script lang="ts">
	// How opaque the parts of some of the marks over the page are.
	import { Slider } from '@ui-kit/core/slider';
	import type { LookWords } from './words.ts';

	type Part = 'outline' | 'fill' | 'glow';

	let {
		words,
		name,
		parts,
		colour,
		onchange,
	}: {
		words: LookWords;
		/** Of what. */
		name: string;
		/** Each from 0 to 1. */
		parts: Readonly<Partial<Record<Part, number>>>;
		/** `#rrggbb` that the marks have. */
		colour: string;
		onchange: (part: Partial<Record<Part, number>>) => void;
	} = $props();

	/** What shows through a colour that is not opaque. */
	const CHECKS = 'repeating-conic-gradient(#8a8a8a 0 25%, #d6d6d6 0 50%) 0 0 / 8px 8px';
</script>

<div class="grid grid-cols-[auto_1fr_2.5rem] items-center gap-x-3 gap-y-2.5">
	{#each Object.entries(parts) as [part, value] (part)}
		{const label = $derived(words[part as Part])}
		{const percent = $derived(`${Math.round(value * 100)} %`)}
		<span aria-hidden="true">{label}</span>
		<Slider
			bind:value={() => value, (to) => onchange({ [part]: to })}
			min={0}
			max={1}
			step={0.01}
			aria-label="{name}: {label}"
			aria-valuetext={percent}
			trackClass="h-2.5"
		>
			{#snippet track()}
				<span
					class="absolute inset-0"
					style:background="linear-gradient(to right, transparent, {colour}), {CHECKS}"
				></span>
			{/snippet}
		</Slider>
		<span class="text-muted-foreground text-right tabular-nums" aria-hidden="true">{percent}</span>
	{/each}
</div>
