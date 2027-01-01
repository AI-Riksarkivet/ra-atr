<script lang="ts">
	// A search through every volume that is open here: the pages that fit best come first.
	import { untrack } from 'svelte';
	import { Replace as ReplaceIcon } from '@lucide/svelte';
	import { Button } from '@ui-kit/core/button';
	import * as Empty from '@ui-kit/core/empty';
	import { SearchInput } from '@ui-kit/core/search-input';
	import { amountOf } from '#lib/amounts.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import { keyIn, SEARCH_ALL_KEYS, takesKeys } from '#lib/keys.ts';
	import { library } from '#lib/library/library.svelte.ts';
	import { amountFound, EXACT, find, TYPED } from '#lib/search/find.svelte.ts';
	import ByMeaning from '#lib/search/ByMeaning.svelte';
	import FindFilter from '#lib/search/FindFilter.svelte';
	import FoundOnPage from '#lib/search/FoundOnPage.svelte';
	import FoundPictures from '#lib/search/FoundPictures.svelte';
	import FoundPages from '#lib/search/FoundPages.svelte';
	import MeaningProgress from '#lib/search/MeaningProgress.svelte';
	import { meaning } from '#lib/search/meaning.svelte.ts';
	import { replace } from '#lib/search/replace.svelte.ts';
	import ReplacePlaces from '#lib/search/ReplacePlaces.svelte';
	import PageTitle from '#lib/shell/PageTitle.svelte';
	import { opened } from '#lib/opened.ts';
	import { CHOSEN } from '#lib/ui/chosen.ts';
	import { Glide } from '#lib/ui/glide.ts';
	import { tip } from '#lib/ui/tips/index.ts';
	import PictureField from '#lib/workspace/PictureField.svelte';
	import { picturesOf } from '#lib/workspace/volume-pictures.ts';
	import FoundColour from '#lib/search/FoundColour.svelte';
	import { PLATE } from '#lib/ui/plate.ts';
	import { tour } from '#lib/tour/tour.svelte.ts';

	const filterId = $props.id();

	let field = $state<HTMLElement | null>(null);
	let beside = $state<FoundOnPage>();
	let results = $state<HTMLElement>();
	// A page that is found again goes to its new place, and what is new comes in softly.
	const glide = new Glide(() => results);
	const foundNow = $derived(glide.to(find.found));
	/** The one that fits best, until the person takes another. */
	const chosen = $derived(
		find.found?.pages.find(({ page }) => page.id === find.chosen) ?? find.found?.pages[0],
	);

	/** Nothing has these words, and nobody has asked yet for what they mean. */
	const canTryMeaning = $derived(
		!meaning.isOn &&
			!EXACT.test(find.query) &&
			!replace.isOpen &&
			!!find.found &&
			!find.isLong &&
			find.found.pages.length === 0,
	);

	/** The volume that a word is replaced in. */
	const volume = $derived(glide.to(replace.isOpen ? library.volume(find.within ?? '') : undefined));
	/** Null where the text is searched. */
	const pictures = $derived(
		find.isForPictures && !volume ? picturesOf(find.among.flatMap(({ pages }) => pages)) : null,
	);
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
		const wait = find.query.trim() === '' || library.volumes.length === 0 ? 0 : TYPED;
		void find.among;
		void find.only;
		void meaning.isOn;
		void meaning.rounds;
		// While a word is replaced its places are looked for there, and here only what the filter can offer.
		const work = volume || find.isForPictures ? () => find.prepare() : () => find.look();
		const timer = setTimeout(() => void work(), wait);
		return () => clearTimeout(timer);
	});

	/** All of it is searched again; the volume that a word is replaced in stays. */
	function clear(): void {
		const kept = volume ? find.within : null;
		find.clearFilter();
		find.within = kept;
		// The button for it is gone then, and the keyboard with it.
		field?.focus();
	}

	function onkeydown(e: KeyboardEvent): void {
		if (e.defaultPrevented || takesKeys(e.target) || !keyIn(SEARCH_ALL_KEYS, e)) return;
		e.preventDefault();
		field?.focus();
	}

	/** How a word can be written, and what is found then. */
	const HOW = [
		['Växjö', 'search.all.how.old'],
		['"kvarn"', 'search.all.how.exact'],
		[null, 'search.all.how.filter'],
	] as const;

	const hasFound = $derived(
		!!find.found && find.found.pages.length + find.found.volumes.length > 0,
	);
	/** How much was found. */
	const said = $derived(
		pictures
			? t('search.all.found', {
					pages: amountOf('search.pictures.count', pictures.length),
					volumes: amountOf(
						'volumes.count',
						new Set(pictures.map(({ page }) => page.volumeId)).size,
					),
				})
			: find.isLong
				? t('search.all.looking')
				: find.found
					? amountFound(find.found)
					: '',
	);
</script>

<svelte:window {onkeydown} />

<PageTitle of={[t('nav.search')]} />
{#if tour.more}<tour.more />{/if}

{#snippet searchField()}
	<div class="w-full min-w-0" role="search">
		{#if find.isForPictures && !volume}
			<PictureField
				bind:ref={field}
				bind:value={
					() => find.query,
					(words) => {
						find.query = words;
						if (words) find.picture = null;
					}
				}
				label={t('search.all')}
				about={t('pictures.own.about')}
				class="w-full"
				onpicture={(picture) => {
					find.query = '';
					find.picture = picture;
				}}
				data-search-all
			/>
		{:else}
			<SearchInput
				bind:ref={field}
				bind:value={find.query}
				label={t(volume ? 'replace.search' : 'search.all')}
				clearLabel={t('search.clear')}
				class="w-full"
				data-search-all
			/>
		{/if}
	</div>
{/snippet}
<!-- They belong to the word in the field, and stand beneath it. -->
{#snippet withWord()}
	<!-- It stays while a word is replaced: the button under it is not to move from under the pointer. -->
	<ByMeaning isReplacing={volume !== undefined} onleave={() => replace.close()} />
	{#if !volume && !find.isForPictures}<MeaningProgress />{/if}
	<div class="flex gap-1.5">
		<Button
			variant="secondary"
			size="sm"
			class={['min-w-0 flex-1', (volume || isWanted) && CHOSEN]}
			aria-expanded={volume !== undefined || isWanted}
			{...tip(t('replace.open.how'))}
			onclick={turnReplace}
			data-action="replace-open"><ReplaceIcon data-icon="inline-start" />{t('replace')}</Button
		>
		{#if volume || !find.isForPictures}<FoundColour />{/if}
	</div>
{/snippet}
{#snippet amount()}
	<p class="text-muted-foreground min-h-5 text-sm" aria-hidden="true">{said}</p>
{/snippet}

<div class="@container flex w-full min-w-0 min-h-0 flex-1 flex-col" data-search-page>
	<h1 class="sr-only">{t('search.all')}</h1>
	<!-- It is seen above the list, which comes and goes; what a screen reader is to hear has to stay. -->
	<p class="sr-only" role="status" data-said>{said}</p>
	<div class="flex min-h-0 flex-1">
		<FindFilter id={filterId} {pictures} one={volume !== undefined} onclear={clear}>
			{#snippet search()}{@render searchField()}{/snippet}
			{#snippet tools()}{@render withWord()}{/snippet}
		</FindFilter>
		<div class="flex min-w-0 flex-1 flex-col">
			<div class="flex min-h-0 w-full flex-1" bind:this={results}>
				{#if volume}
					{#key volume.id}<ReplacePlaces {volume} />{/key}
				{:else if pictures}
					<FoundPictures {pictures} amount={said} />
				{:else if foundNow && hasFound}
					<div
						class="sheet m-1.5 mr-0 flex w-[clamp(18rem,30%,26rem)] shrink-0 flex-col gap-2 overflow-y-auto p-3"
						data-glides="found"
					>
						{@render amount()}
						<FoundPages
							found={foundNow}
							{chosen}
							onchoose={({ page }) => (find.chosen = page.id)}
							onopen={() => beside?.open()}
						/>
					</div>
					<div class="min-w-0 flex-1 p-1.5" data-glides="page">
						{#if chosen}<FoundOnPage bind:this={beside} found={chosen} />{/if}
					</div>
				{:else}
					<div class="relative flex min-w-0 flex-1 overflow-hidden" data-glides="nothing">
						<Empty.Root class={[PLATE, 'mt-12']}>
							<Empty.Header>
								{#if said}<Empty.Title aria-hidden="true">{said}</Empty.Title>{/if}
								<Empty.Description
									>{t(
										!find.found || find.isLong
											? 'search.all.how'
											: canTryMeaning
												? 'search.all.none.meaning'
												: 'search.all.none.why',
									)}</Empty.Description
								>
								{#if canTryMeaning}
									<Button
										variant="secondary"
										class="mt-2"
										onclick={() => {
											meaning.isOn = true;
											field?.focus();
										}}
										data-action="try-meaning">{t('search.all.byMeaning')}</Button
									>
								{/if}
							</Empty.Header>
							{#if !find.found || find.isLong}
								<!-- What a word finds, each beside how it is written. -->
								<dl
									class="grid max-w-160 grid-cols-[auto_1fr] items-baseline gap-x-4 gap-y-3 text-left text-sm"
								>
									{#each HOW as [asked, finds] (finds)}
										<dt class="font-medium whitespace-nowrap">
											{asked ?? t('search.all.how.none')}
										</dt>
										<dd class="text-muted-foreground">{t(finds)}</dd>
									{/each}
								</dl>
							{/if}
						</Empty.Root>
					</div>
				{/if}
			</div>
		</div>
	</div>
</div>
