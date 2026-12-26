<script lang="ts">
	// A colour, of some of the marks over the page or of the app itself: chosen from the app's own, from those that the
	// person keeps, or freely.
	import type { Snippet } from 'svelte';
	import { Button } from '@ui-kit/core/button';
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
		onreset,
		own = $bindable(),
		children,
	}: {
		locale: Locale;
		/** Of what it is the colour. */
		name: string;
		/** `#rrggbb`, or the value of `first`. */
		value: string;
		onValueChange: (value: string) => void;
		/** A choice before the colours. */
		first?: Swatch;
		/** Take back what was chosen; null: nothing was. */
		onreset: (() => void) | null;
		/** The colours that the person keeps among the swatches. */
		own: string[];
		/** What else there is to choose about it. */
		children?: Snippet;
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

	const swatches = $derived<Swatch[]>([
		...(first ? [first] : []),
		...Object.entries(COLOURS).map(([colour, value]) => ({
			value,
			label: words.colours[colour as ColourName],
		})),
	]);
</script>

<div class="flex min-w-0 flex-col">
	<h3 class="px-3 py-2 font-medium">{name}</h3>
	<ColourPicker
		label={name}
		{value}
		{onValueChange}
		{swatches}
		{own}
		onOwnChange={(kept) => (own = kept)}
		{words}
		{children}
	/>
	{#if onreset}
		<Button
			variant="secondary"
			size="sm"
			class="mx-3 mb-3"
			data-action="as-designed"
			onclick={onreset}>{words.reset}</Button
		>
	{/if}
</div>
