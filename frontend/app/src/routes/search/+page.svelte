<script lang="ts">
	// A search through every volume that is open here: the pages that fit best come first.
	import { SearchInput } from '@ui-kit/core/search-input';
	import { t } from '#lib/i18n.svelte.ts';
	import { keyIn, SEARCH_ALL_KEYS, takesKeys } from '#lib/keys.ts';
	import { library } from '#lib/library/library.svelte.ts';
	import { amountFound, find } from '#lib/search/find.svelte.ts';
	import FindFilter from '#lib/search/FindFilter.svelte';
	import FoundOnPage from '#lib/search/FoundOnPage.svelte';
	import FoundPages from '#lib/search/FoundPages.svelte';
	import PageTitle from '#lib/shell/PageTitle.svelte';
	import FilterButton from '#lib/workspace/FilterButton.svelte';

	/** Not at every letter of a word that is typed fast, in milliseconds. */
	const PAUSE = 120;
	const filterId = $props.id();

	let field = $state<HTMLElement | null>(null);
	let beside = $state<FoundOnPage>();
	/** The one that fits best, until the person takes another. */
	const chosen = $derived(
		find.found?.pages.find(({ page }) => page.id === find.chosen) ?? find.found?.pages[0],
	);

	$effect(() => field?.focus());
	$effect(() => {
		// Asked again when a volume comes or goes, too.
		const wait = find.query.trim() === '' || library.volumes.length === 0 ? 0 : PAUSE;
		void find.within;
		void find.only;
		const timer = setTimeout(() => void find.look(), wait);
		return () => clearTimeout(timer);
	});

	function onkeydown(e: KeyboardEvent): void {
		if (e.defaultPrevented || takesKeys(e.target) || !keyIn(SEARCH_ALL_KEYS, e)) return;
		e.preventDefault();
		field?.focus();
	}
</script>

<svelte:window {onkeydown} />

<PageTitle of={[t('nav.search')]} />

<div class="@container flex w-full min-w-0 min-h-0 flex-1 flex-col" data-search-page>
	<h1 class="sr-only">{t('search.all')}</h1>
	<div
		class="border-sidebar-border bg-sidebar flex min-h-11 shrink-0 items-center gap-2 border-b px-2 py-1"
		role="search"
	>
		<SearchInput
			bind:ref={field}
			bind:value={find.query}
			label={t('search.all')}
			clearLabel={t('search.clear')}
			class="w-96"
			data-search-all
		/>
		<FilterButton
			bind:open={find.filterOpen}
			controls={filterId}
			asked={find.asked}
			onclear={() => find.clearFilter()}
		/>
		<p class="text-muted-foreground ml-1 min-w-0 truncate text-sm" role="status">
			{#if find.isLong}{t('search.all.looking')}{:else if find.found}{amountFound(
					find.found,
				)}{/if}
		</p>
	</div>
	{#if find.filterOpen}<FindFilter id={filterId} />{/if}
	<div class="flex min-h-0 w-full flex-1">
		{#if find.found}
			<div class="w-[26rem] shrink-0 overflow-y-auto p-3">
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
			<p class="text-muted-foreground max-w-prose p-6 text-sm">{t('search.all.how')}</p>
		{/if}
	</div>
</div>
