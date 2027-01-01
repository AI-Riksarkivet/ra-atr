<script lang="ts">
	// What is drawn over the page, all in one place: its regions, their lines, the words, and where the model looked. Each
	// is switched on or off by itself, and has its own colour and opacity. Below them are the kinds of region that the page
	// has, each in its colour, which can be left out one by one. The button says which are on, by their colours.
	import { Button } from '@ui-kit/core/button';
	import { Checkbox } from '@ui-kit/core/checkbox';
	import { Kbd } from '@ui-kit/core/kbd';
	import * as Popover from '@ui-kit/core/popover';
	import { Switch } from '@ui-kit/core/switch';
	import { ChevronDown, Layers } from '@lucide/svelte';
	import { byKind, kindName, type Locale } from '@ra-atr/document';
	import { blockColour, HUES } from '#lib/viewer/block-colours.ts';
	import { AS_DESIGNED, type MarkLook } from '#lib/viewer/marks.ts';
	import type { Swatch } from './ColourPicker.svelte';
	import { painted } from './look.ts';
	import Opacity from './Opacity.svelte';
	import { MARKS, type Marks } from './shown.ts';
	import SwatchPicker from './SwatchPicker.svelte';
	import { LOOK_WORDS } from './words.ts';

	let {
		locale,
		marks,
		has,
		found,
		keys = {},
		look = $bindable(),
		own = $bindable(),
		narrowWords = '@max-3xl/tools:sr-only',
		onturn,
	}: {
		locale: Locale;
		/** What is on. */
		marks: readonly Marks[];
		/** What there is to draw on the page. */
		has: ReadonlySet<Marks>;
		/** How many blocks of each kind the page has, by `classKey`. */
		found: ReadonlyMap<string, number>;
		/** The letter that switches each, where one does. */
		keys?: Readonly<Partial<Record<Marks, string>>>;
		look: MarkLook;
		/** The colours that the person keeps among the swatches. */
		own: string[];
		/** The class of the button's word, for where there is little room. */
		narrowWords?: string;
		/** Switch these on or off. */
		onturn: (one: Marks) => void;
	} = $props();

	const uid = $props.id();
	const { teal, orange, violet } = HUES;
	const KINDS = `linear-gradient(90deg, ${teal} 33%, ${orange} 33% 67%, ${violet} 67%)`;

	const said = $derived(LOOK_WORDS[locale]);
	const { areas, words, attention } = $derived(look);
	/** The page reader gives its lines no place of their own: a page that it read is not asked for them. */
	const offered = $derived(MARKS.filter((each) => each !== 'lines' || has.has(each)));
	const isOn = (one: Marks): boolean => marks.includes(one) && has.has(one);
	/** For the button, which is as wide whatever is on. The lines have the regions' colours. */
	const lights = $derived([
		{ paint: areas.colour ?? KINDS, isLit: isOn('regions') || isOn('lines') },
		{ paint: words.colour, isLit: isOn('words') },
		{ paint: attention.colour, isLit: isOn('attention') },
	]);

	/** The kinds that are on the page, and those that something was chosen for on another. */
	const kinds = $derived(
		[...new Set([...found.keys(), ...Object.keys(areas.kinds), ...areas.hidden])].toSorted(byKind),
	);

	/** Whose swatches are open, by the name of the marks or of the kind. */
	let picked = $state<string | null>(null);
	let menu = $state<HTMLElement | null>(null);

	/** What there is to say of a control beyond its name. Svelte's own types do not have `aria-description` yet. */
	const about = (text: string, key?: string): Record<string, string | undefined> => ({
		'aria-description': text,
		'aria-keyshortcuts': key,
	});
	const whatIs = (one: Marks): string => (!has.has(one) && said.none[one]) || said.about[one];

	/** The letters that are shown here do the same here as over the page, but in a field that a colour is written in. */
	function onkeydown(e: KeyboardEvent): void {
		if (
			e.ctrlKey ||
			e.metaKey ||
			e.altKey ||
			(e.target as Element).matches('input:not([type=radio])')
		)
			return;
		const one = offered.find((each) => keys[each]?.toLowerCase() === e.key.toLowerCase());
		if (one && has.has(one)) onturn(one);
	}

	const isDesigned = $derived(JSON.stringify(look) === JSON.stringify(AS_DESIGNED));
	const change = <Of extends keyof MarkLook>(of: Of, to: Partial<MarkLook[Of]>): void => {
		look = { ...look, [of]: { ...look[of], ...to } };
	};
	const turnKind = (kind: string): void =>
		change('areas', {
			hidden: areas.hidden.includes(kind)
				? areas.hidden.filter((other) => other !== kind)
				: [...areas.hidden, kind],
		});
	function reset(): void {
		look = AS_DESIGNED;
		// The button that was pressed goes.
		menu?.querySelector<HTMLElement>('[role=switch]')?.focus();
	}
</script>

{#snippet colour(of: string, name: string, paint: string)}
	<button
		type="button"
		aria-label="{name}: {said.colour}"
		aria-expanded={picked === of}
		class="hover:bg-control-hover aria-expanded:bg-control-hover focus-visible:ring-ring grid size-7 place-items-center rounded-sm outline-none focus-visible:ring-2"
		data-action="colour"
		onclick={() => (picked = picked === of ? null : of)}
	>
		<span
			style:background={paint}
			class="ring-foreground/25 size-4.5 rounded-xs ring-1 forced-color-adjust-none ring-inset"
			aria-hidden="true"
		></span>
	</button>
{/snippet}

{#snippet swatches(
	of: string,
	name: string,
	value: string,
	onValueChange: (value: string) => void,
	first?: Swatch,
)}
	{#if picked === of}
		<div class="col-span-full pt-1 pb-3">
			<SwatchPicker {locale} {name} bind:own {value} {onValueChange} {first} isInline />
		</div>
	{/if}
{/snippet}

{#snippet opacity(name: string, value: number, paint: string, onchange: (value: number) => void)}
	<Opacity label={name} {value} colour={paint} {onchange} />
{/snippet}

<Popover.Root
	onOpenChange={(isOpen) => {
		if (!isOpen) picked = null;
	}}
>
	<Popover.Trigger>
		{#snippet child({ props })}
			<Button
				{...props}
				variant="ghost"
				size="sm"
				class="@max-3xl/tools:px-1.5"
				{...about(said.layersAre)}
				data-tool="layers"
			>
				<Layers data-icon="inline-start" /><span class={narrowWords}>{said.layers}</span>
				<span class="flex gap-0.5" aria-hidden="true">
					{#each lights as { paint, isLit }, i (i)}
						<span
							style:background={isLit ? paint : undefined}
							class={[
								'size-2.5 rounded-2xs ring-1 forced-color-adjust-none ring-inset',
								isLit ? 'ring-foreground/25' : 'ring-field-line',
							]}
						></span>
					{/each}
				</span>
				<ChevronDown data-icon="inline-end" class="text-muted-foreground" />
			</Button>
		{/snippet}
	</Popover.Trigger>
	<Popover.Content
		bind:ref={menu}
		align="start"
		class="max-h-(--bits-popover-content-available-height) w-auto overflow-x-hidden overflow-y-auto text-sm"
		aria-label={said.layers}
		{onkeydown}
		data-layers
	>
		<div
			class="grid grid-cols-[auto_auto_minmax(max-content,1fr)_5rem_5rem_auto] items-center gap-x-2.5 px-3 pt-1.5 pb-2"
		>
			<div
				class="text-muted-foreground col-span-full grid grid-cols-subgrid text-xs leading-6"
				aria-hidden="true"
			>
				<span class="col-start-4">{said.outline}</span><span>{said.fill}</span>
			</div>
			{#each offered as each (each)}
				{const isThere = $derived(has.has(each))}
				{const name = $derived(said.names[each])}
				<div class="col-span-full grid h-8 grid-cols-subgrid items-center" data-layer={each}>
					<Switch
						id="{uid}-{each}"
						bind:checked={() => isOn(each), () => onturn(each)}
						disabled={!isThere}
						{...about(whatIs(each), keys[each])}
					/>
					{#if each === 'regions'}
						{@render colour(each, name, areas.colour ?? KINDS)}
					{:else if each !== 'lines'}
						{@render colour(each, name, look[each].colour)}
					{/if}
					<label
						for="{uid}-{each}"
						class={['col-start-3', !isThere && 'text-muted-foreground']}
						{...about(whatIs(each), keys[each])}>{name}</label
					>
					{#if !isThere || each === 'lines'}
						<span class="text-muted-foreground col-span-2 text-xs"
							>{isThere ? said.asRegions : said.unknown}</span
						>
					{:else if each === 'attention'}
						{const { colour: paint, glow } = $derived(attention)}
						<span></span>
						{@render opacity(`${name}: ${said.fill}`, glow, paint, (to) =>
							change(each, { glow: to }),
						)}
					{:else}
						{const of = each === 'regions' ? 'areas' : each}
						{const { outline, fill } = $derived(look[of])}
						{const paint = $derived(look[of].colour ?? teal)}
						{@render opacity(`${name}: ${said.outline}`, outline, paint, (to) =>
							change(of, { outline: to }),
						)}
						{@render opacity(`${name}: ${said.fill}`, fill, paint, (to) =>
							change(of, { fill: to }),
						)}
					{/if}
					{#if keys[each]}<Kbd aria-hidden="true" class="col-start-6">{keys[each]}</Kbd>{/if}
				</div>
				{#if each === 'regions'}
					{@render swatches(
						each,
						name,
						areas.colour ?? '',
						// One colour for all of them: no kind keeps its own.
						(to) => change('areas', to === '' ? { colour: null } : { colour: to, kinds: {} }),
						{ value: '', label: said.byKind, paint: KINDS },
					)}
				{:else if each !== 'lines'}
					{@render swatches(each, name, look[each].colour, (to) => change(each, { colour: to }))}
				{/if}
			{/each}
			<!-- It has no switch: it is drawn while something is searched for. -->
			<div class="col-span-full grid h-8 grid-cols-subgrid items-center" data-layer="found">
				<span></span>
				{@render colour('found', said.found, look.found.colour)}
				<span class="col-start-3" {...about(said.foundAre)}>{said.found}</span>
				{@render opacity(
					`${said.found}: ${said.outline}`,
					look.found.outline,
					look.found.colour,
					(to) => change('found', { outline: to }),
				)}
				{@render opacity(`${said.found}: ${said.fill}`, look.found.fill, look.found.colour, (to) =>
					change('found', { fill: to }),
				)}
			</div>
			{@render swatches('found', said.found, look.found.colour, (to) =>
				change('found', { colour: to }),
			)}
			{#if kinds.length > 1 || areas.hidden.length > 0}
				<div class="bg-border col-span-full my-2 h-px" aria-hidden="true"></div>
				<h3 class="text-muted-foreground col-span-full text-xs leading-6">{said.kinds}</h3>
				{#each kinds as kind (kind)}
					{const id = `${uid}-kind-${kind}`}
					{const name = $derived(kindName(kind, locale))}
					{const usual = $derived(painted(look, kind, null).areas)}
					<div
						class="col-span-full grid h-7 grid-cols-subgrid items-center"
						data-kind={kind || 'region'}
					>
						<Checkbox
							{id}
							class="justify-self-center"
							bind:checked={() => !areas.hidden.includes(kind), () => turnKind(kind)}
						/>
						{@render colour(id, name, blockColour(kind, areas))}
						<label for={id} class="col-span-3 truncate">{name}</label>
						<span class="text-muted-foreground justify-self-end text-xs tabular-nums"
							>{found.get(kind) ?? 0}</span
						>
					</div>
					{@render swatches(
						id,
						name,
						areas.kinds[kind] ?? '',
						(to) => (look = painted(look, kind, to || null)),
						{ value: '', label: said.asDesigned, paint: blockColour(kind, usual) },
					)}
				{/each}
			{/if}
		</div>
		{#if !isDesigned}
			<div class="border-border flex justify-end border-t px-3 py-2">
				<Button variant="secondary" size="sm" data-action="as-designed" onclick={reset}
					>{said.reset}</Button
				>
			</div>
		{/if}
	</Popover.Content>
</Popover.Root>
