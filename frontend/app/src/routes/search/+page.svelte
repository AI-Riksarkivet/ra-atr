<script lang="ts">
	// A search through every volume that is open here: the pages that fit best come first.
	import { untrack } from 'svelte';
	import { Replace as ReplaceIcon } from '@lucide/svelte';
	import { Button } from '@ui-kit/core/button';
	import * as Empty from '@ui-kit/core/empty';
	import { SearchInput } from '@ui-kit/core/search-input';
	import { t } from '#lib/i18n.svelte.ts';
	import { keyIn, SEARCH_ALL_KEYS, takesKeys } from '#lib/keys.ts';
	import { library } from '#lib/library/library.svelte.ts';
	import { amountFound, find } from '#lib/search/find.svelte.ts';
	import ByMeaning from '#lib/search/ByMeaning.svelte';
	import FindFilter from '#lib/search/FindFilter.svelte';
	import FoundOnPage from '#lib/search/FoundOnPage.svelte';
	import FoundPages from '#lib/search/FoundPages.svelte';
	import MeaningProgress from '#lib/search/MeaningProgress.svelte';
	import { meaning } from '#lib/search/meaning.svelte.ts';
	import { replace } from '#lib/search/replace.svelte.ts';
	import ReplacePlaces from '#lib/search/ReplacePlaces.svelte';
	import PageTitle from '#lib/shell/PageTitle.svelte';
	import { opened } from '#lib/opened.ts';
	import FilterButton from '#lib/workspace/FilterButton.svelte';
	import { look } from '#lib/workspace/look.svelte.ts';
	import { CHOSEN } from '#lib/ui/chosen.ts';
	import { tip } from '#lib/ui/tips/index.ts';

	const filterId = $props.id();
	/** Not at every letter of a word that is typed fast, in milliseconds. */
	const PAUSE = 120;

	let field = $state<HTMLElement | null>(null);
	let beside = $state<FoundOnPage>();
	/** The one that fits best, until the person takes another. */
	const chosen = $derived(
		find.found?.pages.find(({ page }) => page.id === find.chosen) ?? find.found?.pages[0],
	);

	/** The volume that a word is replaced in. */
	const volume = $derived(replace.isOpen ? library.volume(find.within ?? '') : undefined);
	$effect(() => {
		// It was closed: replacing ends with it, and does not begin by itself in the next one that is chosen.
		if (replace.isOpen && !volume) replace.close();
	});

	/** Replace was pressed before it was known in which volume: the volumes, or what is found in them, are still to come. */
	let isWanted = $state(false);
	const isKnown = $derived.by(() => {
		if (!library.restored || library.volumes.length === 0) return false;
		const query = find.query.trim();
		if (find.within !== null || query === '') return true;
		return find.found?.query === query && find.found.searched === find.among.length;
	});

	function turnReplace(): void {
		if (volume) return replace.close();
		isWanted = !isWanted;
	}

	$effect(() => {
		if (!isWanted || !isKnown) return;
		untrack(() => {
			isWanted = false;
			const [latest] = opened.latestFirst(library.volumes);
			const its = library.volume(find.within ?? '') ?? chosen?.volume ?? latest;
			if (!its) return;
			replace.open(its);
			if (find.query.trim() === '') field?.focus();
		});
	});

	$effect(() => {
		// What is to stand there instead is typed first.
		if (untrack(() => !replace.isOpen || find.query.trim() === '')) field?.focus();
	});
	$effect(() => find.keep());
	$effect(() => {
		// Asked again when a volume comes or goes, too.
		const wait = find.query.trim() === '' || library.volumes.length === 0 ? 0 : PAUSE;
		void find.among;
		void find.only;
		void meaning.isOn;
		void meaning.rounds;
		// While a word is replaced its places are looked for there, and here only what the filter can offer.
		const work = volume ? () => find.prepare() : () => find.look();
		const timer = setTimeout(() => void work(), wait);
		return () => clearTimeout(timer);
	});

	/** All of it is searched again; the volume that a word is replaced in stays. */
	function clear(): void {
		const kept = volume ? find.within : null;
		find.clearFilter();
		find.within = kept;
	}

	function onkeydown(e: KeyboardEvent): void {
		if (e.defaultPrevented || takesKeys(e.target) || !keyIn(SEARCH_ALL_KEYS, e)) return;
		e.preventDefault();
		field?.focus();
	}

	const hasFound = $derived(
		!!find.found && find.found.pages.length + find.found.volumes.length > 0,
	);
	/** How much was found. */
	const said = $derived(
		find.isLong ? t('search.all.looking') : find.found ? amountFound(find.found) : '',
	);
</script>

<svelte:window {onkeydown} />

<PageTitle of={[t('nav.search')]} />

{#snippet searchField(width: string)}
	<div class={['min-w-0', width]} role="search">
		<SearchInput
			bind:ref={field}
			bind:value={find.query}
			label={t(volume ? 'replace.search' : 'search.all')}
			clearLabel={t('search.clear')}
			class="w-full"
			data-search-all
		/>
	</div>
{/snippet}
<!-- They belong to the word in the field, and stand by it: beneath it in the column, else beside it. -->
{#snippet withWord(inColumn: boolean)}
	{#if !volume}<ByMeaning /><MeaningProgress />{/if}
	<Button
		variant="secondary"
		size="sm"
		class={[inColumn && 'w-full', (volume || isWanted) && CHOSEN]}
		aria-expanded={volume !== undefined || isWanted}
		{...tip(t('replace.open.how'))}
		onclick={turnReplace}
		data-action="replace-open"><ReplaceIcon data-icon="inline-start" />{t('replace')}</Button
	>
{/snippet}
{#snippet amount()}
	<p class="text-muted-foreground min-h-5 text-sm" aria-hidden="true">{said}</p>
{/snippet}

<div class="@container flex w-full min-w-0 min-h-0 flex-1 flex-col" data-search-page>
	<h1 class="sr-only">{t('search.all')}</h1>
	<!-- It is seen above the list, which comes and goes; what a screen reader is to hear has to stay. -->
	<p class="sr-only" role="status" data-said>{said}</p>
	<div class="flex min-h-0 flex-1">
		{#if look.searchFilter}
			<FindFilter id={filterId} one={volume !== undefined}>
				{#snippet search()}{@render searchField('w-full')}{/snippet}
				{#snippet tools()}{@render withWord(true)}{/snippet}
			</FindFilter>
		{/if}
		<div class="flex min-w-0 flex-1 flex-col">
			<div
				class="border-sidebar-border bg-sidebar flex min-h-11 shrink-0 items-center gap-2 border-b px-2 py-1"
				role="toolbar"
				aria-label={t('gallery.tools')}
			>
				{#if !look.searchFilter}{@render searchField('w-64')}{/if}
				<FilterButton
					bind:open={look.searchFilter}
					controls={filterId}
					asked={find.asked - (volume ? 1 : 0)}
					onclear={clear}
				/>
				{#if !look.searchFilter}{@render withWord(false)}{/if}
			</div>
			<div class="flex min-h-0 w-full flex-1">
				{#if volume}
					{#key volume.id}<ReplacePlaces {volume} />{/key}
				{:else if find.found && hasFound}
					<div class="flex w-[26rem] shrink-0 flex-col gap-2 overflow-y-auto p-3">
						{@render amount()}
						{#key find.found}
							<FoundPages
								found={find.found}
								{chosen}
								onchoose={({ page }) => (find.chosen = page.id)}
								onopen={() => beside?.open()}
							/>
						{/key}
					</div>
					<div class="min-w-0 flex-1 py-2 pr-2">
						{#if chosen}<FoundOnPage bind:this={beside} found={chosen} />{/if}
					</div>
				{:else}
					<Empty.Root class="justify-start pt-16">
						<Empty.Header>
							{#if said}<Empty.Title aria-hidden="true">{said}</Empty.Title>{/if}
							<Empty.Description
								>{t(
									find.found && !find.isLong ? 'search.all.none.why' : 'search.all.how',
								)}</Empty.Description
							>
						</Empty.Header>
						{#if find.found && find.asked > 0}
							<Empty.Content>
								<Button variant="secondary" size="sm" onclick={clear}>{t('filter.clear')}</Button>
							</Empty.Content>
						{/if}
					</Empty.Root>
				{/if}
			</div>
		</div>
	</div>
</div>
