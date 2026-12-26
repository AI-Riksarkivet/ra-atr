<script lang="ts">
	// How the marks over the page look: the regions in the colours of their kinds, or all in one, and the words, with what
	// is searched for; and how opaque each is. What has a colour stands beside the picker, which is for the one that is
	// chosen there. A kind can be left out of the page there too.
	import { Button } from '@ui-kit/core/button';
	import * as Popover from '@ui-kit/core/popover';
	import { Eye, EyeOff, Palette } from '@lucide/svelte';
	import { byKind, kindName, type Locale } from '@ra-atr/document';
	import { blockColour, HUES } from '#lib/viewer/block-colours.ts';
	import { AS_DESIGNED, type MarkLook } from '#lib/viewer/marks.ts';
	import KindMark from './KindMark.svelte';
	import { painted } from './look.ts';
	import Opacities from './Opacities.svelte';
	import type { Marks } from './shown.ts';
	import SwatchPicker from './SwatchPicker.svelte';
	import { LOOK_WORDS } from './words.ts';

	let {
		locale,
		look = $bindable(),
		own = $bindable(),
		found,
		marks,
		attention,
	}: {
		locale: Locale;
		look: MarkLook;
		/** The colours that the person keeps among the swatches. */
		own: string[];
		/** How many blocks of each kind the page has, by `classKey`. */
		found: ReadonlyMap<string, number>;
		/** What is drawn over the page: that is what the picker is for to begin with. */
		marks: Marks;
		/** Where the model looked can be drawn, in the colour of the words. */
		attention: boolean;
	} = $props();

	/** What has a colour: all regions, the words, or one kind of region by its key. */
	type Coloured = 'regions' | 'words' | { kind: string };

	const BY_KIND = 'kind';
	const { teal, orange, violet } = HUES;
	const KINDS = `linear-gradient(90deg, ${teal} 33%, ${orange} 33% 67%, ${violet} 67%)`;

	const said = $derived(LOOK_WORDS[locale]);
	const nameOf = (kind: string): string => kindName(kind, locale);
	const { areas, words } = $derived(look);
	/** The kinds that are on the page, and those that something was chosen for on another. */
	const kinds = $derived(
		[...new Set([...found.keys(), ...Object.keys(areas.kinds), ...areas.hidden])].toSorted(byKind),
	);
	let picked = $state.raw<Coloured | null>(null);
	const at = $derived.by((): Coloured => {
		const isGone = typeof picked === 'object' && picked && !kinds.includes(picked.kind);
		if (picked && !isGone) return picked;
		return marks === 'words' || marks === 'attention' ? 'words' : 'regions';
	});

	const isSame = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
	const changeAreas = (to: Partial<MarkLook['areas']>): void => {
		look = { ...look, areas: { ...areas, ...to } };
	};
	const changeWords = (to: Partial<MarkLook['words']>): void => {
		look = { ...look, words: { ...words, ...to } };
	};
	const turn = (kind: string): void =>
		changeAreas({
			hidden: areas.hidden.includes(kind)
				? areas.hidden.filter((other) => other !== kind)
				: [...areas.hidden, kind],
		});
</script>

{#snippet swatch(paint: string)}
	<span
		style:background={paint}
		class="ring-foreground/25 size-4.5 shrink-0 rounded-xs ring-1 forced-color-adjust-none ring-inset"
		aria-hidden="true"
	></span>
{/snippet}

{#snippet choice(of: Coloured)}
	<button
		type="button"
		aria-pressed={isSame(at, of)}
		class="hover:bg-control aria-pressed:bg-secondary aria-pressed:text-secondary-foreground focus-visible:ring-ring flex h-7 min-w-0 flex-1 items-center gap-2 rounded-sm px-1.5 text-left outline-none focus-visible:ring-2"
		onclick={() => (picked = of)}
	>
		{#if of === 'regions'}
			{@render swatch(areas.colour ?? KINDS)}{said.regions}
		{:else if of === 'words'}
			{@render swatch(words.colour)}{said.words}
		{:else}
			<KindMark kind={of.kind} {areas} />
			<span
				class={[
					'min-w-0 flex-1 truncate',
					areas.hidden.includes(of.kind) && 'text-muted-foreground line-through',
				]}>{nameOf(of.kind)}</span
			>
			<span class="text-muted-foreground tabular-nums">{found.get(of.kind)}</span>
		{/if}
	</button>
{/snippet}

<Popover.Root
	onOpenChange={(isOpen) => {
		if (!isOpen) picked = null;
	}}
>
	<Popover.Trigger>
		{#snippet child({ props })}
			<Button {...props} variant="ghost" size="icon-sm" aria-label={said.look} data-tool="colours"
				><Palette /></Button
			>
		{/snippet}
	</Popover.Trigger>
	<Popover.Content
		align="start"
		class="flex max-h-(--bits-popover-content-available-height) w-auto max-w-[calc(100vw-1rem)] overflow-x-hidden overflow-y-auto p-0 text-xs max-sm:flex-col"
		aria-label={said.look}
		data-marks-look
	>
		<div
			class="border-border flex max-h-96 w-52 flex-col gap-px overflow-y-auto p-1.5 max-sm:w-64 max-sm:overflow-visible max-sm:border-b sm:border-r"
			role="group"
			aria-label={said.lookOf}
		>
			<div class="flex">{@render choice('words')}</div>
			<div class="flex">{@render choice('regions')}</div>
			{#each kinds as kind (kind)}
				{const isHidden = $derived(areas.hidden.includes(kind))}
				<div class="flex items-center gap-px pl-3" data-kind={kind || 'region'}>
					{@render choice({ kind })}
					<Button
						variant="ghost"
						size="icon-sm"
						aria-pressed={isHidden}
						aria-label={said.hide(nameOf(kind))}
						class="text-muted-foreground aria-pressed:bg-transparent"
						data-action="kind-hide"
						onclick={() => turn(kind)}
						>{#if isHidden}<EyeOff />{:else}<Eye />{/if}</Button
					>
				</div>
			{/each}
		</div>
		<div class="w-64">
			{#if at === 'regions'}
				{const name = $derived(said.regions)}
				<SwatchPicker
					{locale}
					{name}
					bind:own
					value={areas.colour ?? BY_KIND}
					onValueChange={(to) =>
						// One colour for all of them: no kind keeps its own.
						changeAreas(to === BY_KIND ? { colour: null } : { colour: to, kinds: {} })}
					first={{ value: BY_KIND, label: said.byKind, paint: KINDS }}
					onreset={isSame(areas, AS_DESIGNED.areas) ? null : () => changeAreas(AS_DESIGNED.areas)}
				>
					<Opacities
						words={said}
						{name}
						parts={{ outline: areas.outline, fill: areas.fill }}
						colour={areas.colour ?? teal}
						onchange={changeAreas}
					/>
				</SwatchPicker>
			{:else if at === 'words'}
				{const name = $derived(said.words)}
				<SwatchPicker
					{locale}
					{name}
					bind:own
					value={words.colour}
					onValueChange={(colour) => changeWords({ colour })}
					onreset={isSame(words, AS_DESIGNED.words) ? null : () => changeWords(AS_DESIGNED.words)}
				>
					<Opacities
						words={said}
						{name}
						parts={{
							outline: words.outline,
							fill: words.fill,
							...(attention && { glow: words.glow }),
						}}
						colour={words.colour}
						onchange={changeWords}
					/>
				</SwatchPicker>
			{:else}
				{const { kind } = $derived(at)}
				<SwatchPicker
					{locale}
					name={nameOf(kind)}
					bind:own
					value={blockColour(kind, areas)}
					onValueChange={(colour) => (look = painted(look, kind, colour))}
					onreset={Object.hasOwn(areas.kinds, kind)
						? () => (look = painted(look, kind, null))
						: null}
				/>
			{/if}
		</div>
	</Popover.Content>
</Popover.Root>
