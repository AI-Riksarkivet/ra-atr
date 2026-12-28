<script lang="ts">
	// The start: every volume that this browser keeps, the last opened first, after the card that opens more. At a first
	// visit the app's own examples are there.
	import * as Alert from '@ui-kit/core/alert';
	import { Button } from '@ui-kit/core/button';
	import { Skeleton } from '@ui-kit/core/skeleton';
	import { Compass } from '@lucide/svelte';
	import { t } from '#lib/i18n.svelte.ts';
	import { EXAMPLES_ID } from '#lib/library/examples.ts';
	import { library } from '#lib/library/library.svelte.ts';
	import PageTitle from '#lib/shell/PageTitle.svelte';
	import { goToExamples } from '#lib/start/open.ts';
	import OpenArchive from '#lib/start/OpenArchive.svelte';
	import OpenPictures from '#lib/start/OpenPictures.svelte';
	import VolumeCard from '#lib/start/VolumeCard.svelte';
	import { tour } from '#lib/tour/tour.svelte.ts';

	/** With the card that opens more: four rows of them on a wide screen. */
	const FIRST = 23;
	let all = $state(false);
	const volumes = $derived(library.volumes.toReversed());
</script>

<PageTitle />

<div class="relative flex w-full min-w-0 flex-1 flex-col overflow-y-auto">
	<!-- What this browser keeps is read in a moment; until then nobody knows whether there is a volume. -->
	{#if library.restored}
		<div class="mx-auto flex w-full max-w-[100rem] flex-col gap-6 px-6 py-5" data-start>
			<div class="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
				<h1 class="flex items-baseline gap-3 text-xl">
					{t('volumes.title')}
					<span class="text-muted-foreground text-sm tabular-nums">{volumes.length}</span>
				</h1>
				<div class="flex max-w-full flex-wrap items-start justify-end gap-x-4 gap-y-2">
					<!-- The tour goes with the examples. Whoever has removed them can have both back. -->
					{#if library.examplesComing || library.volume(EXAMPLES_ID)}
						<Button variant="secondary" onclick={() => tour.begin()} data-action="tour"
							><Compass data-icon="inline-start" />{t('tour.begin')}</Button
						>
					{:else}
						<Button variant="secondary" onclick={goToExamples} data-action="examples"
							>{t('examples.title')}</Button
						>
					{/if}
					<OpenArchive />
				</div>
			</div>
			{#if !library.keeps && !library.outdated}
				<Alert.Root variant="warning" size="sm">
					<Alert.Description>{t('kept.nowhere.why')}</Alert.Description>
				</Alert.Root>
			{/if}
			<ul class="grid grid-cols-[repeat(auto-fit,minmax(17rem,1fr))] gap-4">
				<li class="min-w-0"><OpenPictures /></li>
				{#if library.examplesComing}
					<li aria-hidden="true"><Skeleton class="size-full rounded-lg" /></li>
				{/if}
				{#each all ? volumes : volumes.slice(0, FIRST) as volume (volume.id)}
					<li class="min-w-0"><VolumeCard {volume} /></li>
				{/each}
			</ul>
			{#if !all && volumes.length > FIRST}
				<Button variant="secondary" size="sm" class="self-start" onclick={() => (all = true)}
					>{t('volumes.all', { n: volumes.length })}</Button
				>
			{/if}
		</div>
	{/if}
</div>
