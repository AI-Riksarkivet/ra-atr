<script lang="ts">
	// A search through every volume that is open here: the pages that fit best come first.
	import { untrack } from 'svelte';
	import { Replace as ReplaceIcon } from '@lucide/svelte';
	import { Button } from '@ui-kit/core/button';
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
	import { CHOSEN } from '#lib/ui/chosen.ts';
	import { tip } from '#lib/ui/tips/index.ts';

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
		return find.found?.query === query && find.found.searched === library.volumes.length;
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
	$effect(() => {
		// Asked again when a volume comes or goes, too.
		const wait = find.query.trim() === '' || library.volumes.length === 0 ? 0 : PAUSE;
		void find.within;
		void find.only;
		void meaning.isOn;
		void meaning.rounds;
		// While a word is replaced its places are looked for there, and here only what the filter can offer.
		const work = volume ? () => find.prepare() : () => find.look();
		const timer = setTimeout(() => void work(), wait);
		return () => clearTimeout(timer);
	});

	function onkeydown(e: KeyboardEvent): void {
		if (e.defaultPrevented || takesKeys(e.target) || !keyIn(SEARCH_ALL_KEYS, e)) return;
		e.preventDefault();
		field?.focus();
	}

	/** How much was found. */
	const said = $derived(
		find.isLong ? t('search.all.looking') : find.found ? amountFound(find.found) : '',
	);
</script>

<svelte:window {onkeydown} />

<PageTitle of={[t('nav.search')]} />

{#snippet amount()}
	<p class="text-muted-foreground min-h-5 text-sm" aria-hidden="true">{said}</p>
{/snippet}

<div class="@container flex w-full min-w-0 min-h-0 flex-1 flex-col" data-search-page>
	<h1 class="sr-only">{t('search.all')}</h1>
	<div
		class="border-sidebar-border bg-sidebar flex min-h-11 shrink-0 items-center gap-2 border-b px-2 py-1"
		role="search"
	>
		<!-- It is seen above the list, which comes and goes; what a screen reader is to hear has to stay. -->
		<p class="sr-only" role="status">{said}</p>
		<!-- In a narrow window the field gives way first, and the names in the lists after it. -->
		<SearchInput
			bind:ref={field}
			bind:value={find.query}
			label={t(volume ? 'replace.search' : 'search.all')}
			clearLabel={t('search.clear')}
			class="w-80 min-w-40 shrink-[99999]"
			data-search-all
		/>
		{#if !volume}<ByMeaning />{/if}
		<FindFilter one={volume !== undefined} />
		<div class="ml-auto flex min-w-0 items-center gap-2">
			{#if !volume}<MeaningProgress />{/if}
			<Button
				variant="ghost"
				size="sm"
				class={volume || isWanted ? CHOSEN : ''}
				aria-expanded={volume !== undefined || isWanted}
				{...tip(t('replace.open.how'))}
				onclick={turnReplace}
				data-action="replace-open"><ReplaceIcon data-icon="inline-start" />{t('replace')}</Button
			>
		</div>
	</div>
	<div class="flex min-h-0 w-full flex-1">
		{#if volume}
			{#key volume.id}<ReplacePlaces {volume} />{/key}
		{:else if find.found}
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
			<div class="text-muted-foreground flex max-w-prose flex-col gap-2 p-6 text-sm">
				{@render amount()}
				<p>{t('search.all.how')}</p>
			</div>
		{/if}
	</div>
</div>
