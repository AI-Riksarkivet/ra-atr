<script lang="ts">
	// The start: one field to open something with, and under it every volume that this browser keeps, that one first which
	// was open last. At a first visit the pages that come with the app are there instead.
	import * as Alert from '@ui-kit/core/alert';
	import { Button } from '@ui-kit/core/button';
	import { Compass } from '@lucide/svelte';
	import { asset } from '$app/paths';
	import { t } from '#lib/i18n.svelte.ts';
	import { EXAMPLES, EXAMPLES_ID } from '#lib/library/examples.ts';
	import { library } from '#lib/library/library.svelte.ts';
	import { opened } from '#lib/opened.ts';
	import PageTitle from '#lib/shell/PageTitle.svelte';
	import ExampleCard from '#lib/start/ExampleCard.svelte';
	import Handwriting from '#lib/start/Handwriting.svelte';
	import { goToExamples } from '#lib/start/open.ts';
	import OpenField from '#lib/start/OpenField.svelte';
	import VolumeCard from '#lib/start/VolumeCard.svelte';
	import { tour } from '#lib/tour/tour.svelte.ts';

	/** So many are shown at first: some rows of them on a wide screen. */
	const FIRST = 24;
	let all = $state(false);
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
		<div class="@container flex min-h-full flex-col" data-start>
			<section
				class={[
					'relative flex min-h-[clamp(17rem,79svh-15rem,34rem)] shrink-0 flex-col items-center justify-center gap-[clamp(1rem,3svh,1.75rem)] overflow-hidden p-6',
					isEmpty && 'flex-1',
				]}
			>
				<Handwriting />
				<img
					src={asset('lion-letter.svg')}
					alt=""
					width="112"
					height="112"
					class="relative -mb-3 size-28 [@media(max-height:50rem)]:size-18 [@media(max-height:43rem)]:hidden"
				/>
				<h1 class="relative text-center text-2xl font-medium text-balance @4xl:text-3xl">
					{t('start.question')}
				</h1>
				<OpenField />
				{#if !library.keeps && !library.outdated}
					<Alert.Root variant="warning" size="sm" class="bg-card relative max-w-180">
						<Alert.Description>{t('kept.nowhere.why')}</Alert.Description>
					</Alert.Root>
				{/if}
				{#if isEmpty}{@render bringBack()}{/if}
			</section>
			{#if !isEmpty}
				<div class="mx-auto flex w-full max-w-[100rem] flex-col gap-3 px-6 pt-2 pb-6">
					<div class="flex min-h-8 items-center gap-3">
						<h2 class="text-lg font-medium whitespace-nowrap">
							{#if isFirstVisit}
								{t('examples.try')}
							{:else}
								{t('volumes.yours')}
								<span class="text-muted-foreground ml-1 text-sm font-normal tabular-nums"
									>{volumes.length}</span
								>
							{/if}
						</h2>
						{#if isFirstVisit}
							<p class="text-muted-foreground min-w-0 truncate text-sm">
								{t('examples.try.about')}
							</p>
						{/if}
						<!-- The tour goes with the examples. Whoever has removed them can have both back. -->
						<div class="ml-auto">
							{#if hasExamples}
								<Button variant="secondary" onclick={() => tour.begin()} data-action="tour"
									><Compass data-icon="inline-start" />{t('tour.begin')}</Button
								>
							{:else}
								{@render bringBack()}
							{/if}
						</div>
					</div>
					{#if isFirstVisit}
						<ul class="grid grid-cols-2 gap-4 @2xl:grid-cols-3 @6xl:grid-cols-6">
							{#each EXAMPLES as example, i (example.name)}
								<li class="min-w-0"><ExampleCard {example} number={i + 1} /></li>
							{/each}
						</ul>
					{:else}
						<ul class="grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-4">
							{#each all ? volumes : volumes.slice(0, FIRST) as volume, i (volume.id)}
								{const isLast = $derived(i === 0 && opened.wasIn(volume))}
								<li class={['min-w-0', isLast && '@xl:col-span-2']}>
									<VolumeCard {volume} {isLast} />
								</li>
							{/each}
						</ul>
						{#if !all && volumes.length > FIRST}
							<Button variant="secondary" class="self-start" onclick={() => (all = true)}
								>{t('volumes.all', { n: volumes.length })}</Button
							>
						{/if}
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
