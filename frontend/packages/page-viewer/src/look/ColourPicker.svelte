<script lang="ts" module>
	export interface Swatch {
		/** What choosing it gives: a colour as `#rrggbb`, or a name for what `paint` shows. */
		readonly value: string;
		readonly label: string;
		/** A CSS background, where the value is no colour. */
		readonly paint?: string;
	}
</script>

<script lang="ts">
	// A colour, chosen from swatches, or on a palette with its hue below it, or written. The palette is adapted from
	// Baby UI's `color-picker` (https://github.com/kanakkholwal/baby-ui, Apache-2.0; see THIRD_PARTY.md). Each swatch is a
	// radio button's, so that the arrow keys and screen readers find what they know.
	import { Button } from '@ui-kit/core/button';
	import { Input } from '@ui-kit/core/input';
	import { Slider } from '@ui-kit/core/slider';
	import { cn } from '@ui-kit/core/utils';
	import { Check, Plus, X } from '@lucide/svelte';
	import { hexOf, hsvOf, inkOn, readHex, type Hsv } from './colour.ts';
	import type { LookWords } from './words.ts';

	let {
		value,
		onValueChange,
		first,
		swatches,
		own,
		onOwnChange,
		label,
		words,
		isInline = false,
	}: {
		/** A colour as `#rrggbb`, or the value of a swatch that is none. */
		value: string;
		onValueChange: (value: string) => void;
		/** What it is in as designed, before the colours. */
		first?: Swatch;
		swatches: readonly Swatch[];
		/** Colours that the person keeps among the swatches. */
		own: readonly string[];
		onOwnChange: (own: string[]) => void;
		/** What the colour is for. */
		label: string;
		words: LookWords;
		/** It has a line of a list for itself: swatches alone, the last of which opens the palette. */
		isInline?: boolean;
	} = $props();

	const name = $props.id();
	/** So many colours are kept; the oldest gives way. */
	const MOST_KEPT = 8;

	const chosen = $derived([first, ...swatches].find((swatch) => swatch?.value === value));
	const colour = $derived(readHex(value));

	/** What was picked on the palette: a grey has no hue of its own, and black no strength. */
	let picked = $state.raw<{ hex: string; hsv: Hsv } | null>(null);
	const hsv = $derived<Hsv>(
		picked && picked.hex === colour ? picked.hsv : colour ? hsvOf(colour) : [0, 0, 100],
	);
	const [hue, strength, brightness] = $derived(hsv);

	function pick(next: Hsv): void {
		const hex = hexOf(next);
		picked = { hex, hsv: next };
		onValueChange(hex);
	}

	const within = (share: number): number => 100 * Math.min(Math.max(share, 0), 1);

	function point(e: PointerEvent & { currentTarget: HTMLElement }): void {
		if (e.type === 'pointerdown') e.currentTarget.setPointerCapture(e.pointerId);
		else if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
		const box = e.currentTarget.getBoundingClientRect();
		pick([
			hue,
			within((e.clientX - box.left) / box.width),
			within(1 - (e.clientY - box.top) / box.height),
		]);
	}

	const STEPS: Readonly<Record<string, readonly [number, number]>> = {
		ArrowRight: [1, 0],
		ArrowLeft: [-1, 0],
		ArrowUp: [0, 1],
		ArrowDown: [0, -1],
	};

	function step(e: KeyboardEvent): void {
		const by = STEPS[e.key];
		if (!by) return;
		e.preventDefault();
		const size = e.shiftKey ? 0.1 : 0.01;
		pick([hue, within(strength / 100 + by[0] * size), within(brightness / 100 + by[1] * size)]);
	}

	/** What is being written in the field; null: it shows the colour. */
	let written = $state<string | null>(null);

	function write(): void {
		const hex = readHex(written ?? '');
		written = null;
		if (hex) onValueChange(hex);
	}

	const isNew = $derived(
		colour !== null && !own.includes(colour) && swatches.every((swatch) => swatch.value !== colour),
	);

	const drop = (hex: string): void => onOwnChange(own.filter((each) => each !== hex));

	/** All of them, on the swatch that opens the palette. */
	const ANY = 'conic-gradient(#f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)';
	let isOpen = $state(false);
	const size = $derived(isInline ? 'size-5.5' : 'size-6');
</script>

{#snippet swatch({ value: each, label, paint }: Swatch, kept: boolean)}
	{const checked = $derived(each === (chosen?.value ?? colour))}
	<span class={['group/swatch relative', size]}>
		<label class="block cursor-pointer">
			<input
				type="radio"
				{name}
				value={each}
				{checked}
				aria-label={label}
				onchange={() => onValueChange(each)}
				onkeydown={(e) => {
					if (kept && (e.key === 'Delete' || e.key === 'Backspace')) drop(each);
				}}
				class="peer sr-only"
			/>
			<span
				aria-hidden="true"
				style:background={paint ?? each}
				style:color={inkOn(paint ? '#000000' : each)}
				class={cn(
					'ring-foreground/20 peer-focus-visible:outline-ring grid place-items-center rounded-sm ring-1 forced-color-adjust-none ring-inset peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 [&_svg]:size-3.5 [&_svg]:stroke-3',
					size,
					checked && 'ring-foreground ring-2',
				)}
			>
				{#if checked}<Check />{/if}
			</span>
		</label>
		{#if kept}
			<button
				type="button"
				tabindex="-1"
				aria-label={words.drop(each)}
				onclick={() => drop(each)}
				class="bg-foreground text-background absolute -top-1.5 -right-1.5 grid size-4 place-items-center rounded-full opacity-0 transition-opacity duration-(--duration-fast) group-focus-within/swatch:opacity-100 group-hover/swatch:opacity-100 pointer-coarse:opacity-100"
				><X class="size-2.5 stroke-3" aria-hidden="true" /></button
			>
		{/if}
	</span>
{/snippet}

<div class="flex flex-col gap-3" data-slot="colour-picker">
	<fieldset
		aria-label={label}
		class={['flex flex-wrap items-center', isInline ? 'gap-1' : 'gap-2']}
		data-slot="swatches"
	>
		{#if first}
			{@render swatch(first, false)}
			<span class="bg-border mx-0.5 h-4 w-px" aria-hidden="true"></span>
		{/if}
		{#each swatches as each (each.value)}{@render swatch(each, false)}{/each}
		{#each own as hex (hex)}{@render swatch({ value: hex, label: hex }, true)}{/each}
		{#if isInline}
			<button
				type="button"
				aria-label={words.free}
				aria-expanded={isOpen}
				style:background={ANY}
				class={[
					'ring-foreground/20 focus-visible:outline-ring aria-expanded:ring-foreground rounded-sm ring-1 forced-color-adjust-none outline-none ring-inset focus-visible:outline-2 focus-visible:outline-offset-2 aria-expanded:ring-2',
					size,
				]}
				data-action="palette"
				onclick={() => (isOpen = !isOpen)}
			></button>
		{/if}
	</fieldset>
	{#if !isInline || isOpen}
		<div
			role="slider"
			tabindex="0"
			aria-label="{label}: {words.palette}"
			aria-valuemin={0}
			aria-valuemax={100}
			aria-valuenow={Math.round(strength)}
			aria-valuetext="{Math.round(strength)} %, {Math.round(brightness)} %"
			style:background="linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff,
			transparent), hsl({hue} 100% 50%)"
			class="focus-visible:ring-ring relative h-28 w-full cursor-crosshair touch-none rounded-md forced-color-adjust-none outline-none focus-visible:ring-2 focus-visible:ring-offset-1"
			onpointerdown={point}
			onpointermove={point}
			onkeydown={step}
		>
			{#if colour}
				<span
					aria-hidden="true"
					style:left="{strength}%"
					style:top="{100 - brightness}%"
					style:background={colour}
					class="pointer-events-none absolute size-3.5 -translate-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgb(0_0_0/0.4)]"
				></span>
			{/if}
		</div>
		<div class="flex items-center gap-3">
			<span
				aria-hidden="true"
				style:background={chosen?.paint ?? colour}
				class="ring-foreground/20 size-7 shrink-0 rounded-full ring-1 forced-color-adjust-none ring-inset"
			></span>
			<Slider
				bind:value={() => Math.round(hue), (to) => pick([to, strength || 100, brightness || 100])}
				min={0}
				max={360}
				aria-label="{label}: {words.hue}"
				aria-valuetext="{Math.round(hue)}°"
				trackClass="h-2.5"
			>
				{#snippet track()}
					<span
						class="absolute inset-0 forced-color-adjust-none"
						style:background="linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)"
					></span>
				{/snippet}
			</Slider>
		</div>
		<div class="flex items-center gap-2">
			<Input
				size="sm"
				value={written ?? colour ?? ''}
				placeholder="#rrggbb"
				aria-label="{label}: {words.code}"
				aria-invalid={written !== null && readHex(written) === null}
				spellcheck={false}
				autocomplete="off"
				class="font-mono"
				oninput={(e: Event) => (written = (e.currentTarget as HTMLInputElement).value)}
				onblur={write}
				onkeydown={(e: KeyboardEvent) => {
					if (e.key === 'Enter') write();
				}}
			/>
			<Button
				variant="secondary"
				size="icon-sm"
				aria-label={words.keep}
				disabled={!isNew}
				onclick={() => onOwnChange([...own, colour!].slice(-MOST_KEPT))}><Plus /></Button
			>
		</div>
	{/if}
</div>
