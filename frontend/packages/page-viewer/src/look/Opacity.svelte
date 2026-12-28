<script lang="ts">
	// How opaque a part of the marks over the page is: a slider that shows the colour as it is drawn there.
	import { Slider } from '@ui-kit/core/slider';

	let {
		label,
		value,
		colour,
		onchange,
	}: {
		/** Of what: the slider's name. */
		label: string;
		/** From 0 to 1. */
		value: number;
		/** `#rrggbb` that the marks have. */
		colour: string;
		onchange: (value: number) => void;
	} = $props();

	/** What shows through a colour that is not opaque. */
	const CHECKS = 'repeating-conic-gradient(#8a8a8a 0 25%, #d6d6d6 0 50%) 0 0 / 8px 8px';
</script>

<Slider
	bind:value={() => value, onchange}
	min={0}
	max={1}
	step={0.01}
	aria-label={label}
	aria-valuetext="{Math.round(value * 100)} %"
	trackClass="h-2"
>
	{#snippet track()}
		<span
			class="absolute inset-0"
			style:background="linear-gradient(to right, transparent, {colour}), {CHECKS}"
		></span>
	{/snippet}
</Slider>
