<script lang="ts" module>
	/** The page comes with motion once, when the app is opened, and is there already whenever somebody comes back to it. */
	let wasSeen = false;
</script>

<script lang="ts">
	// The start: what the app does, one field to open something with, and under it the volumes that were open last. All of
	// them are on a page of their own (`/volumes`). At a first visit the pages that come with the app are there instead.
	import * as Alert from '@ui-kit/core/alert';
	import { Button } from '@ui-kit/core/button';
	import { Compass } from '@lucide/svelte';
	import { resolve } from '$app/paths';
	import { t } from '#lib/i18n.svelte.ts';
	import { EXAMPLES, EXAMPLES_ID } from '#lib/library/examples.ts';
	import { library } from '#lib/library/library.svelte.ts';
	import { opened } from '#lib/opened.ts';
	import PageTitle from '#lib/shell/PageTitle.svelte';
	import ExampleCard from '#lib/start/ExampleCard.svelte';
	import Handwriting from '#lib/start/Handwriting.svelte';
	import Lion from '#lib/start/Lion.svelte';
	import { goToExamples } from '#lib/start/open.ts';
	import OpenField from '#lib/start/OpenField.svelte';
	import ReadLine from '#lib/start/ReadLine.svelte';
	import '#lib/start/start.css';
	import VolumeCard from '#lib/start/VolumeCard.svelte';
	import { tour } from '#lib/tour/tour.svelte.ts';
	import { tip } from '#lib/ui/tips/index.ts';

	const isArriving = !wasSeen;
	wasSeen = true;
	/** So many are shown: a row of them on a wide screen, where the first one is twice as wide. */
	const LATEST = 4;
	const volumes = $derived(opened.latestFirst(library.volumes));
	const hasExamples = $derived(library.examplesComing || !!library.volume(EXAMPLES_ID));
	/** Whoever has removed the examples too has the whole page for the field. */
	const isEmpty = $derived(volumes.length === 0 && !library.examplesComing);
	/** Nothing of the person's own is there. */
	const isFirstVisit = $derived(!isEmpty && volumes.every(({ id }) => id === EXAMPLES_ID));
</script>

<PageTitle />

<div class="relative flex w-full min-w-0 flex-1 flex-col overflow-y-auto">
	<!-- What this browser keeps is read in a moment; until then nobody knows whether there is a volume. -->
	{#if library.restored}
		<div
			class="@container flex min-h-full flex-col"
			data-start
			data-arriving={isArriving || undefined}
		>
			<section
				class={[
					'relative flex shrink-0 flex-col items-center justify-center gap-[clamp(1rem,3svh,1.75rem)] overflow-hidden p-6 pt-18',
					isFirstVisit
						? 'min-h-[clamp(17rem,100svh-15rem,50rem)]'
						: 'min-h-[clamp(17rem,79svh-15rem,34rem)]',
					isEmpty && 'flex-1',
				]}
			>
				<Handwriting />
				<Lion
					class="relative -mb-3 size-28 [@media(max-height:50rem)]:size-18 [@media(max-height:43rem)]:hidden"
				/>
				<div class="relative flex flex-col items-center gap-2 text-center">
					<h1 class="text-2xl font-medium text-balance @4xl:text-3xl">{t('start.question')}</h1>
					<p class="text-base text-balance">{t('start.what')}</p>
				</div>
				<ReadLine />
				<OpenField />
				{#if !library.keeps && !library.outdated}
					<Alert.Root variant="warning" size="sm" class="bg-card relative max-w-180">
						<Alert.Description>{t('kept.nowhere.why')}</Alert.Description>
					</Alert.Root>
				{/if}
				{#if isEmpty}{@render bringBack()}{/if}
			</section>
			{#if !isEmpty}
				<div class="mx-auto flex w-full max-w-[100rem] flex-col gap-3 px-6 pt-2 pb-4">
					<div class="flex min-h-8 items-center gap-3">
						<h2 class="text-lg font-medium whitespace-nowrap">
							{#if isFirstVisit}
								{t('examples.try')}
							{:else}
								{t('volumes.latest')}
							{/if}
						</h2>
						{#if isFirstVisit}
							<p class="text-muted-foreground min-w-0 truncate text-sm">
								{t('examples.try.about')}
							</p>
						{/if}
						<!-- The tour goes with the examples. Whoever has removed them can have both back. -->
						<div class="ml-auto flex items-center gap-2">
							{#if volumes.length > LATEST}
								<Button variant="secondary" href={resolve('/volumes')}
									>{t('volumes.all', { n: volumes.length })}</Button
								>
							{/if}
							{#if hasExamples}
								<Button
									variant="secondary"
									onclick={() => tour.begin()}
									{...tip(t('tour.about'))}
									data-action="tour"><Compass data-icon="inline-start" />{t('tour.begin')}</Button
								>
							{:else}
								{@render bringBack()}
							{/if}
						</div>
					</div>
					{#if isFirstVisit}
						<ul class="grid grid-cols-3 gap-3 @4xl:grid-cols-6">
							{#each EXAMPLES as example, i (example.name)}
								<li class="min-w-0" data-rise style:--n={i}>
									<ExampleCard {example} number={i + 1} />
								</li>
							{/each}
						</ul>
					{:else}
						<ul class="grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-4">
							{#each volumes.slice(0, LATEST) as volume, i (volume.id)}
								{const isLast = $derived(i === 0 && opened.wasIn(volume))}
								<li class={['min-w-0', isLast && '@xl:col-span-2']} data-rise style:--n={i}>
									<VolumeCard {volume} {isLast} />
								</li>
							{/each}
						</ul>
					{/if}
				</div>
			{/if}
		</div>
	{/if}
</div>

{#snippet bringBack()}
	<Button variant="secondary" class="relative" onclick={goToExamples} data-action="examples"
		>{t('examples.back')}</Button
	>
{/snippet}
