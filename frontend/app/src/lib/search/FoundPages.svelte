<script lang="ts">
	// What a search through all volumes has found: the pages that fit best come first.
	import { Button } from '@ui-kit/core/button';
	import { cardVariants } from '@ui-kit/core/card';
	import { t } from '#lib/i18n.svelte.ts';
	import { titleOf } from '#lib/library/library.svelte.ts';
	import { numberOf } from '#lib/scans/pages.ts';
	import MarkedText from '#lib/ui/MarkedText.svelte';
	import type { Found, FoundPage } from './find.svelte.ts';
	import { tip } from '#lib/ui/tips/index.ts';
	import PageFace from '#lib/start/PageFace.svelte';
	import VolumeCard from '#lib/start/VolumeCard.svelte';

	let {
		found,
		chosen,
		onchoose,
		onopen,
	}: {
		found: Found;
		/** The page that is shown beside them. */
		chosen: FoundPage | undefined;
		onchoose: (one: FoundPage) => void;
		onopen: () => void;
	} = $props();

	/** So many are shown at a time. */
	const MANY = 30;
	/** Anew with everything that is found. */
	let shown = $derived.by(() => {
		void found;
		return MANY;
	});
	const rest = $derived(found.pages.length - shown);

	/** With the arrows to the one below and the one above, which is shown then. */
	function onkeydown(e: KeyboardEvent): void {
		const by = { ArrowDown: 1, ArrowUp: -1 }[e.key];
		if (!by) return;
		const all = [
			...(e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('[data-found-page]'),
		];
		const to = all[all.indexOf(e.target as HTMLElement) + by];
		if (!to) return;
		e.preventDefault();
		to.focus();
		to.click();
	}
</script>

<div class="flex flex-col gap-4" data-found>
	{#if found.volumes.length > 0}
		<ul class="grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-4">
			{#each found.volumes as volume (volume.id)}
				<li class="min-w-0"><VolumeCard {volume} /></li>
			{/each}
		</ul>
	{/if}
	<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
	<ol class="flex flex-col gap-2" {onkeydown}>
		{#each found.pages.slice(0, shown) as one (one.page.id)}
			{const { page, volume, lines, isAbout, isSimilar } = $derived(one)}
			<li class="min-w-0" data-glides={page.id}>
				<button
					type="button"
					class={cardVariants({
						interactive: true,
						class:
							'focus-visible:ring-ring aria-[current=true]:border-primary aria-[current=true]:bg-accent flex min-h-24 w-full text-left outline-none focus-visible:ring-2',
					})}
					aria-current={one === chosen}
					onclick={() => onchoose(one)}
					ondblclick={onopen}
					data-found-page
				>
					<span class="flex w-20 shrink-0"><PageFace {page} /></span>
					<span class="flex min-w-0 flex-1 flex-col gap-0.5 px-3 py-1.5">
						<span class="flex min-w-0 flex-wrap items-baseline gap-x-2">
							<span class="max-w-full truncate text-sm font-medium">{titleOf(volume)}</span>
							<span class="text-muted-foreground text-xs whitespace-nowrap tabular-nums"
								>{t('page.number', { n: numberOf(page) })}</span
							>
							{#if isAbout}
								<span
									class="text-muted-foreground text-xs whitespace-nowrap"
									{...tip(t('search.meaning.found.what'))}
									data-about>{t('search.meaning.found')}</span
								>
							{:else if isSimilar}
								<span
									class="text-muted-foreground text-xs whitespace-nowrap"
									{...tip(t('search.similar.found.what'))}
									data-similar>{t('search.similar.found')}</span
								>
							{/if}
						</span>
						<span class="text-foreground min-w-0 text-sm leading-5">
							{#each lines() as { id, text, ranges } (id)}
								<span class="block truncate"><MarkedText {text} found={ranges} /></span>
							{/each}
						</span>
					</span>
				</button>
			</li>
		{/each}
	</ol>
	{#if rest > 0}
		<Button variant="secondary" class="self-start" onclick={() => (shown += MANY)}
			>{t('search.all.more', { n: Math.min(rest, MANY) })}</Button
		>
	{/if}
</div>
