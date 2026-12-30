<script lang="ts">
	// What a scan's place in the gallery holds, always as wide as the others: when it is cut, its two pages share the
	// place, joined at the fold, and nothing beside it moves. They have its number between them: which one is the left
	// page is to be seen.
	import { Button } from '@ui-kit/core/button';
	import { Crop } from '@lucide/svelte';
	import { foundLines } from '@ra-atr/document';
	import { t } from '#lib/i18n.svelte.ts';
	import { sharesOf } from '#lib/scans/pages.ts';
	import type { ImageDocument } from '#lib/types.ts';
	import { isArrangeable } from './arrangeable.ts';
	import { doubtInWords } from './fit-in-words.ts';
	import { figureInWords, type PageOrder } from './gallery-sort.ts';
	import type { PageFacts } from './page-facts.svelte.ts';
	import PageTile from './PageTile.svelte';

	let {
		facts,
		name,
		high,
		finds,
		sortedBy,
		query,
		last,
		tabStop,
		picked,
		picking,
		onpick,
		onarrange,
	}: {
		/** Of its pages, or of the one that is asked for. */
		facts: readonly PageFacts[];
		/** What it is called besides its number. */
		name: string | undefined;
		/** How high its picture is, in pixels, while it can be seen; else 0. */
		high: number;
		/** What is searched for was found in a text. */
		finds: boolean;
		/** What the pages are in order by: they say how much of it they have. */
		sortedBy: PageOrder;
		/** What is searched for; '' for nothing. */
		query: string;
		/** The page that was open last: a person who comes back from it finds it in view. */
		last: ImageDocument | undefined;
		/** The page that the Tab key comes to: the only one of all, by its id. */
		tabStop: string | undefined;
		/** The pages that are picked, by their ids. */
		picked: ReadonlySet<string>;
		/** Pages are being picked: a click picks one too, instead of opening it. */
		picking: boolean;
		/** `row`: and all from the last picked one to here. */
		onpick: (page: ImageDocument, row: boolean) => void;
		/** Cut and crop it. */
		onarrange: () => void;
	} = $props();

	const nameId = $props.id();
	const first = $derived(facts[0].page);
	const shares = $derived(sharesOf(facts.map(({ page }) => page)));
</script>

{#each facts as each, i (each.page.id)}
	{const page = $derived(each.page)}
	<PageTile
		{page}
		joined={facts.length > 1}
		share={shares[i]}
		{high}
		certainty={each.result === 'checked' ? null : each.certainty}
		figure={figureInWords(each, sortedBy)}
		tags={each.tags}
		doubt={doubtInWords(each.doubtfulTable)}
		{finds}
		found={query ? foundLines(page, each.text.finds(query)) : []}
		{query}
		nameId={name && nameId}
		last={facts.some(({ page }) => page.id === last?.id)}
		tabindex={page.id === tabStop ? 0 : -1}
		picked={picked.has(page.id)}
		{picking}
		onpick={(row) => onpick(page, row)}
	/>
{/each}
{#if facts.length > 1}
	<span
		class="pointer-events-none z-2 col-span-full row-start-2 self-center justify-self-center text-sm font-medium tabular-nums"
		aria-hidden="true">{first.pageNumber}</span
	>
{/if}
{#if name}
	<span
		id={nameId}
		class="text-muted-foreground pointer-events-none z-2 col-span-full row-start-3 truncate px-3 text-center text-xs leading-4"
		>{name}</span
	>
{/if}
{#if isArrangeable(first)}
	<!-- A finger would not see it: it cuts and crops on the page itself. -->
	<Button
		variant="ghost"
		size="icon-sm"
		class="bg-background/80 z-2 col-span-full row-start-1 m-1.5 self-end justify-self-end opacity-0 backdrop-blur group-hover/scan:opacity-100 focus-visible:opacity-100 pointer-coarse:hidden"
		aria-label={t('scan.title', { n: first.pageNumber })}
		tabindex={facts.some(({ page }) => page.id === tabStop) ? 0 : -1}
		onclick={onarrange}
		data-arrange={first.id}><Crop /></Button
	>
{/if}
