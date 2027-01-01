<script lang="ts">
	// What is searched: some volumes or all, of some years, regions of some kinds, lines that ask for a look or name somebody.
	import type { Snippet } from 'svelte';
	import { Button } from '@ui-kit/core/button';
	import { amountOf } from '#lib/amounts.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import { library } from '#lib/library/library.svelte.ts';
	import FilterColumn from '#lib/ui/FilterColumn.svelte';
	import { isOpen, RangeFilter, scaleFor, type Range } from '#lib/ui/range-filter/index.ts';
	import KindMenu from '#lib/workspace/KindMenu.svelte';
	import StateMenu from '#lib/workspace/StateMenu.svelte';
	import TagMenu from '#lib/workspace/TagMenu.svelte';
	import TextRanges from '#lib/workspace/TextRanges.svelte';
	import { kindsAmong, type VolumePicture } from '#lib/workspace/volume-pictures.ts';
	import { find } from './find.svelte.ts';
	import { SOUGHT } from './searched.ts';
	import WithinMenu from './WithinMenu.svelte';
	import { eachYear } from './years.ts';

	let {
		id,
		one,
		pictures,
		search,
		tools,
		onclear,
	}: {
		id: string;
		/** One volume at a time is chosen, and not all of them. */
		one: boolean;
		/** They are searched, and not the text. */
		pictures: readonly VolumePicture[] | null;
		search: Snippet;
		tools: Snippet;
		/** All of it is searched again. */
		onclear: () => void;
	} = $props();

	/** What a person looks for apart from the rest, by `classKey`. */
	const USUAL = ['text', 'marginalia', 'table'];
	const states = $derived(
		SOUGHT.map((state) => ({ state, count: find.tally?.states[state] ?? 0 })),
	);
	const spread = $derived({
		certainty: find.tally?.certainty ?? [],
		length: find.tally?.length ?? [],
	});
	const missing = $derived.by(() => {
		if (spread.certainty.length > 0) return null;
		return spread.length[0] === undefined ? 'unread' : 'notSent';
	});

	/** The volume that a word is replaced in is no filter. */
	const asked = $derived(find.asked - (one ? 1 : 0));
	const years = $derived(eachYear(library.volumes));
	/** One year alone is no choice. */
	const hasYears = $derived(new Set(years).size > 1 || !isOpen(find.years));
	const said = ({ from, to }: Range): string => {
		if (from === null && to === null) return t('filter.any');
		if (to === null) return t('filter.years.from', { from: String(from) });
		if (from === null) return t('filter.years.to', { to: String(to - 1) });
		return from === to - 1 ? String(from) : `${from}–${to - 1}`;
	};
</script>

<FilterColumn {id} {search} {tools} data-find-filter>
	{#snippet heading()}
		<!-- As high with the button as without it: nothing beneath it moves. -->
		<div class="flex min-h-7 items-center justify-between">
			<h2 class="text-sm font-medium">{t('filter')}</h2>
			{#if asked > 0}
				<Button variant="secondary" size="sm" onclick={onclear} data-action="filter-clear"
					>{t('filter.clear')}</Button
				>
			{/if}
		</div>
	{/snippet}
	{#snippet menus()}
		<WithinMenu {one} />
		{#if pictures}
			<KindMenu
				label={t('pictures.kinds')}
				found={kindsAmong(pictures)}
				bind:asked={find.pictureKinds}
				wide
			/>
		{:else}
			<KindMenu
				label={t('search.all.only')}
				found={find.tally?.kinds ?? new Map()}
				always={USUAL}
				bind:asked={() => find.only.kinds, (kinds) => (find.only = { ...find.only, kinds })}
				wide
			/>
			<StateMenu
				{states}
				bind:asked={() => find.only.states, (states) => (find.only = { ...find.only, states })}
				wide
			/>
			<TagMenu
				found={find.tally?.tags ?? new Map()}
				bind:asked={() => find.only.tags, (tags) => (find.only = { ...find.only, tags })}
				wide
			/>
		{/if}
	{/snippet}
	{#if hasYears && !one}
		<RangeFilter
			label={t('filter.years')}
			about={t('filter.years.about')}
			values={years}
			scale={scaleFor(years, find.years, { first: Math.min(...years) })}
			range={find.years}
			onRangeChange={(asked) => (find.years = asked)}
			say={said}
			sayEnd={(end) => t(end === 'from' ? 'filter.lower' : 'filter.upper')}
			sayCount={(n, range) => `${said(range)}: ${amountOf('volumes.count', n)}`}
			sayAt={String}
		/>
	{/if}
	{#if !pictures}
		<TextRanges
			of="line"
			{missing}
			{spread}
			bind:ranges={
				() => find.only,
				({ certainty, length }) => (find.only = { ...find.only, certainty, length })
			}
			tall
		/>
	{/if}
</FilterColumn>
