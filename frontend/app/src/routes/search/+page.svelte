<script lang="ts">
	// A search through every volume that is open here: the pages that fit best come first.
	import { SearchInput } from '@ui-kit/core/search-input';
	import { Select } from '@ui-kit/core/select';
	import { t } from '#lib/i18n.svelte.ts';
	import { keyIn, SEARCH_ALL_KEYS, takesKeys } from '#lib/keys.ts';
	import { library, titleOf } from '#lib/library/library.svelte.ts';
	import { opened } from '#lib/opened.ts';
	import { amountFound, find } from '#lib/search/find.svelte.ts';
	import FoundPages from '#lib/search/FoundPages.svelte';
	import PageTitle from '#lib/shell/PageTitle.svelte';

	/** Not at every letter of a word that is typed fast, in milliseconds. */
	const PAUSE = 120;
	const ALL = 'all';

	let field = $state<HTMLElement | null>(null);
	const volumes = $derived(opened.latestFirst(library.volumes));

	$effect(() => field?.focus());
	$effect(() => {
		// Asked again when a volume comes or goes, too.
		const wait = find.query.trim() === '' || library.volumes.length === 0 ? 0 : PAUSE;
		void find.within;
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

<div class="@container flex w-full min-w-0 flex-1 flex-col overflow-y-auto" data-search-page>
	<h1 class="sr-only">{t('search.all')}</h1>
	<div
		class="border-sidebar-border bg-sidebar sticky top-0 z-10 flex min-h-11 shrink-0 items-center gap-2 border-b px-2 py-1"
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
		{#if volumes.length > 1}
			<div class="w-64">
				<Select
					ariaLabel={t('search.all.within')}
					value={find.within ?? ALL}
					options={[
						{ value: ALL, label: t('search.all.everywhere') },
						...volumes.map((volume) => ({ value: volume.id, label: titleOf(volume) })),
					]}
					onValueChange={(to: string) => (find.within = to === ALL ? null : to)}
				/>
			</div>
		{/if}
		<p class="text-muted-foreground ml-1 min-w-0 truncate text-sm" role="status">
			{#if find.isLong}{t('search.all.looking')}{:else if find.found}{amountFound(
					find.found,
				)}{/if}
		</p>
	</div>
	<div class="mx-auto flex w-full max-w-[100rem] flex-1 flex-col p-6">
		{#if find.found}
			{#key find.found}<FoundPages found={find.found} />{/key}
		{:else}
			<p class="text-muted-foreground max-w-prose text-sm">{t('search.all.how')}</p>
		{/if}
	</div>
</div>
