<script lang="ts">
	// What a search through all volumes has found, in place of the volumes: the pages that fit best come first.
	import { resolve } from '$app/paths';
	import { Button } from '@ui-kit/core/button';
	import { cardVariants } from '@ui-kit/core/card';
	import { pagePath } from '#lib/addresses.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import { titleOf } from '#lib/library/library.svelte.ts';
	import { numberOf } from '#lib/scans/pages.ts';
	import MarkedText from '#lib/ui/MarkedText.svelte';
	import { look } from '#lib/workspace/look.svelte.ts';
	import type { Found } from './find.svelte.ts';
	import PageFace from '#lib/start/PageFace.svelte';
	import VolumeCard from '#lib/start/VolumeCard.svelte';

	let { found }: { found: Found } = $props();

	/** So many are shown at a time. */
	const MANY = 30;
	let shown = $state(MANY);
	const rest = $derived(found.pages.length - shown);
</script>

<div class="flex flex-col gap-4" data-found>
	{#if found.pages.length === 0 && found.volumes.length === 0}
		<p class="text-muted-foreground text-sm">{t('search.all.none.why')}</p>
	{/if}
	{#if found.volumes.length > 0}
		<ul class="grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-4">
			{#each found.volumes as volume (volume.id)}
				<li class="min-w-0"><VolumeCard {volume} /></li>
			{/each}
		</ul>
	{/if}
	<ol class="grid grid-cols-1 gap-3 @4xl:grid-cols-2">
		{#each found.pages.slice(0, shown) as { page, volume, lines, words } (page.id)}
			<li class="min-w-0">
				<a
					href={resolve(pagePath(page))}
					class={cardVariants({
						interactive: true,
						class:
							'focus-visible:ring-ring focus-visible:ring-offset-background flex h-28 outline-none focus-visible:ring-2 focus-visible:ring-offset-2',
					})}
					onclick={() => (look.sought = { page: page.id, words })}
					data-found-page
				>
					<span class="flex w-28 shrink-0"><PageFace {page} /></span>
					<span class="flex min-w-0 flex-1 flex-col gap-1 px-3 py-2">
						<span class="flex min-w-0 items-baseline gap-2">
							<span class="truncate text-sm font-medium">{titleOf(volume)}</span>
							<span class="text-muted-foreground text-xs whitespace-nowrap tabular-nums"
								>{t('page.number', { n: numberOf(page) })}</span
							>
						</span>
						<span class="text-foreground min-w-0 text-sm leading-5">
							{#each lines() as { id, text, ranges } (id)}
								<span class="block truncate"><MarkedText {text} found={ranges} /></span>
							{/each}
						</span>
					</span>
				</a>
			</li>
		{/each}
	</ol>
	{#if rest > 0}
		<Button variant="secondary" class="self-start" onclick={() => (shown += MANY)}
			>{t('search.all.more', { n: Math.min(rest, MANY) })}</Button
		>
	{/if}
</div>
