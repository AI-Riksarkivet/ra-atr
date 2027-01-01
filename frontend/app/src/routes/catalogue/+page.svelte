<script lang="ts">
	// The archive's catalogue, searched on this app's own server: fonds with their series and volumes. A volume is
	// opened from here with what the catalogue says of it.
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import * as Alert from '@ui-kit/core/alert';
	import { Button } from '@ui-kit/core/button';
	import * as Collapsible from '@ui-kit/core/collapsible';
	import * as Empty from '@ui-kit/core/empty';
	import { SearchInput } from '@ui-kit/core/search-input';
	import { Spinner } from '@ui-kit/core/spinner';
	import { ChevronRight, Dices } from '@lucide/svelte';
	import { rangesOf } from '@ra-atr/document';
	import { volumePath } from '#lib/addresses.ts';
	import { amountOf } from '#lib/amounts.ts';
	import { fetchRandomVolume, searchCatalog, type CatalogResult } from '#lib/api.ts';
	import { fondsOf } from '#lib/catalogue/tree.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import { openArchive, whyNotOpened } from '#lib/library/open-archive.ts';
	import PageTitle from '#lib/shell/PageTitle.svelte';
	import MarkedText from '#lib/ui/MarkedText.svelte';
	import WaitButton from '#lib/ui/WaitButton.svelte';

	const PART = 200;

	let query = $state('');
	let results = $state.raw<readonly CatalogResult[]>([]);
	let total = $state(0);
	let searching = $state(false);
	/** The reference code of the volume that is being opened. */
	let opening = $state<string | null>(null);
	let error = $state<string | null>(null);
	/** The search got no answer: nobody knows what there is. */
	let isUnanswered = $state(false);

	const wanted = $derived(query.trim());
	const fonds = $derived(fondsOf(results));

	let round = 0;
	let timer: ReturnType<typeof setTimeout>;

	async function search(more = false): Promise<void> {
		const mine = ++round;
		searching = true;
		const answer = await searchCatalog({
			q: wanted || undefined,
			mode: 'fts',
			limit: PART,
			offset: more ? results.length : 0,
		}).catch(() => null);
		// Another search was begun meanwhile.
		if (mine !== round) return;
		searching = false;
		isUnanswered = !answer;
		error = answer ? null : t('catalogue.failed');
		if (!answer) return;
		results = more ? [...results, ...answer.results] : answer.results;
		total = answer.total;
	}

	async function open(reference: string, info?: CatalogResult): Promise<void> {
		opening = reference;
		error = null;
		try {
			const { volume } = await openArchive(reference, info);
			await goto(resolve(volumePath(volume.id)));
		} catch (failure) {
			error = whyNotOpened(failure);
		} finally {
			opening = null;
		}
	}

	async function openRandom(): Promise<void> {
		opening = '';
		try {
			const { reference_code: reference } = await fetchRandomVolume();
			await open(reference);
		} catch {
			error = t('catalogue.failed');
			opening = null;
		}
	}

	onMount(() => {
		void search();
		return () => clearTimeout(timer);
	});
</script>

<PageTitle of={[t('nav.catalogue')]} />

<div class="relative flex w-full min-w-0 flex-1 flex-col overflow-y-auto">
	<div class="mx-auto flex w-full max-w-[100rem] flex-col gap-6 px-6 py-5 max-md:px-3">
		<header class="sheet flex min-h-12 flex-wrap items-center gap-3 px-3 py-2">
			<h1 class="text-xl">{t('nav.catalogue')}</h1>
			<p class="text-muted-foreground text-sm tabular-nums" role="status">
				{#if searching}
					<Spinner size="sm" label={t('catalogue.searching')} />
				{:else if !isUnanswered}
					{amountOf('volumes', total)}
				{/if}
			</p>
			<WaitButton
				variant="secondary"
				size="sm"
				class="ml-auto"
				disabled={opening !== null && opening !== ''}
				isWaiting={opening === ''}
				waits={t('volume.opening.short')}
				onclick={openRandom}><Dices data-icon="inline-start" />{t('catalogue.random')}</WaitButton
			>
		</header>
		<div class="bg-background sticky top-0 z-10 -my-2 py-2" role="search">
			<SearchInput
				label={t('catalogue.search')}
				clearLabel={t('search.clear')}
				class="w-96 max-w-full"
				bind:value={query}
				onValueChange={() => {
					clearTimeout(timer);
					timer = setTimeout(() => void search(), 400);
				}}
			/>
		</div>
		{#if error}
			<Alert.Root variant="destructive" size="sm" live="polite">
				<Alert.Description class="flex flex-wrap items-center gap-3 break-words">
					{error}
					{#if isUnanswered}
						<Button
							variant="secondary"
							size="sm"
							disabled={searching}
							onclick={() => void search()}
							data-action="search-again">{t('tryAgain')}</Button
						>
					{/if}
				</Alert.Description>
			</Alert.Root>
		{/if}
		{#if fonds.length === 0 && !searching && !isUnanswered}
			<Empty.Root variant="card">
				<Empty.Header><Empty.Title>{t('catalogue.none')}</Empty.Title></Empty.Header>
			</Empty.Root>
		{/if}
		<ul class="divide-border bg-card divide-y overflow-hidden rounded-lg border empty:hidden">
			{#each fonds as { key, title, archive, creator, description, volumes, series } (key)}
				<li>
					<Collapsible.Root open={fonds.length < 6 || wanted !== ''}>
						<Collapsible.Trigger
							class="hover:bg-accent/70 focus-visible:ring-ring group flex w-full items-center gap-3 px-3 py-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset"
						>
							<ChevronRight
								class="size-4 shrink-0 transition-transform duration-(--duration-fast) group-data-[state=open]:rotate-90"
							/>
							<span class="flex min-w-0 flex-1 flex-col">
								<span class="truncate text-sm"
									><MarkedText text={title} found={rangesOf(title, wanted)} /></span
								>
								<span class="text-muted-foreground truncate text-xs"
									>{[archive, creator, description].filter(Boolean).join(' · ')}</span
								>
							</span>
							<span class="text-muted-foreground shrink-0 text-xs tabular-nums"
								>{amountOf('volumes', volumes)}</span
							>
						</Collapsible.Trigger>
						<Collapsible.Content>
							{#each series as { title: name, volumes: own } (name)}
								{#if name}
									<h2 class="text-muted-foreground px-10 pt-2 pb-1 text-xs">
										<MarkedText text={name} found={rangesOf(name, wanted)} />
									</h2>
								{/if}
								<ul class="pb-2">
									{#each own as volume (volume.reference_code)}
										<li>
											<button
												type="button"
												class="hover:bg-accent/70 focus-visible:ring-ring flex w-full flex-wrap items-baseline gap-x-3 px-10 py-1.5 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-inset disabled:opacity-60 md:flex-nowrap"
												disabled={opening !== null}
												onclick={() => open(volume.reference_code, volume)}
											>
												<span class="w-16 shrink-0 tabular-nums">{volume.volume_id}</span>
												<span class="text-muted-foreground w-28 shrink-0 truncate tabular-nums"
													>{volume.date_text}</span
												>
												<!-- In a narrow window it stands under the volume's number and years. -->
												<span
													class="min-w-0 truncate empty:hidden max-md:order-1 max-md:basis-full md:flex-1 md:empty:block"
													>{#if volume.description}<MarkedText
															text={volume.description}
															found={rangesOf(volume.description, wanted)}
														/>{/if}</span
												>
												{#if opening === volume.reference_code}<Spinner
														size="sm"
														label={t('volume.opening')}
													/>{/if}
												<span
													class="text-muted-foreground font-mono text-xs break-all max-md:order-2 max-md:basis-full md:shrink-0"
													>{volume.reference_code}</span
												>
											</button>
										</li>
									{/each}
								</ul>
							{/each}
						</Collapsible.Content>
					</Collapsible.Root>
				</li>
			{/each}
		</ul>
		{#if results.length < total}
			<Button
				variant="secondary"
				class="self-center"
				disabled={searching}
				onclick={() => search(true)}>{t('catalogue.more', { n: total - results.length })}</Button
			>
		{/if}
	</div>
</div>
