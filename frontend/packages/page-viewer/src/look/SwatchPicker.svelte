<script lang="ts">
	// A colour, of some of the marks over the page or of the app itself: chosen from the app's own, from those that the
	// person keeps, or freely.
	import type { Locale } from '@ra-atr/document';
	import { HUES } from '#lib/viewer/block-colours.ts';
	import ColourPicker, { type Swatch } from './ColourPicker.svelte';
	import { LOOK_WORDS, type ColourName } from './words.ts';

	let {
		locale,
		name,
		value,
		onValueChange,
		first,
		own = $bindable(),
		isInline = false,
	}: {
		locale: Locale;
		/** Of what it is the colour. */
		name: string;
		/** `#rrggbb`, or the value of `first`. */
		value: string;
		onValueChange: (value: string) => void;
		/** What it is in as designed, before the colours. */
		first?: Swatch;
		/** The colours that the person keeps among the swatches. */
		own: string[];
		/** It has a line of a list for itself, below what it is for. */
		isInline?: boolean;
	} = $props();

	/** Blue is left out: it marks what is chosen. */
	const COLOURS: Readonly<Record<ColourName, string>> = {
		red: '#d02f2f',
		orange: HUES.orange,
		amber: HUES.amber,
		ochre: HUES.ochre,
		green: HUES.green,
		teal: HUES.teal,
		cyan: '#0095b3',
		violet: HUES.violet,
		magenta: HUES.magenta,
		black: '#1c1c1c',
		white: '#ffffff',
	};
	const words = $derived(LOOK_WORDS[locale]);

	const swatches = $derived<Swatch[]>(
		Object.entries(COLOURS).map(([colour, value]) => ({
			value,
			label: words.colours[colour as ColourName],
		})),
	);
</script>

{#snippet picker()}
	<ColourPicker
		label={name}
		{value}
		{onValueChange}
		{first}
		{swatches}
		{own}
		onOwnChange={(kept) => (own = kept)}
		{words}
		{isInline}
	/>
{/snippet}

{#if isInline}
	{@render picker()}
{:else}
	<div class="flex min-w-0 flex-col gap-2 p-3">
		<h3 class="font-medium">{name}</h3>
		{@render picker()}
	</div>
{/if}
