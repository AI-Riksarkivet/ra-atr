<script lang="ts">
	// The page that is chosen among those that were found: its picture, close up where it fits best, with the words marked.
	import { untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { ArrowRight } from '@lucide/svelte';
	import { Button } from '@ui-kit/core/button';
	import { foundOn, PageFocus, PageStage } from '@ra-atr/page-viewer';
	import { shownOn } from '@ra-atr/page-viewer/light';
	import { pagePath } from '#lib/addresses.ts';
	import { blockName } from '#lib/block-names.ts';
	import { reading } from '#lib/engine/reading.svelte.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import { library, titleOf } from '#lib/library/library.svelte.ts';
	import { numberOf } from '#lib/scans/pages.ts';
	import DriftingInk from '#lib/shell/DriftingInk.svelte';
	import { wordPlaces } from '#lib/word-places/word-places.svelte.ts';
	import { look, stageWording } from '#lib/workspace/look.svelte.ts';
	import type { FoundPage } from './find.svelte.ts';

	let {
		found,
		onclose,
	}: {
		found: FoundPage;
		/** Where the page can be put away. */
		onclose?: () => void;
	} = $props();

	const { page, volume, finds, words } = $derived(found);
	const focus = new PageFocus();
	let stage = $state<PageStage>();
	const marked = $derived(foundOn(page, finds()));

	$effect(() => {
		const shown = page;
		untrack(() => {
			focus.clear();
			void library.show(shown);
			void wordPlaces.place(shown);
		});
	});

	const best = $derived(found.lines()[0]);
	/** To the line that fits best, large enough to read. */
	function toBest(): void {
		const line = best?.id;
		const group = page.groups.find(({ lineIds }) => line !== undefined && lineIds.includes(line));
		if (group && line !== undefined) stage?.follow({ group: group.id, line });
	}
	/** The same place, found again, does not take the person back to it. */
	const place = $derived(JSON.stringify([page.id, words, best?.id, best?.ranges]));
	$effect(() => {
		void place;
		untrack(toBest);
	});

	/** The page is opened with what was searched for, in this window. */
	function bring(): void {
		look.sought = { page: page.id, words };
	}
	function onclick(e: MouseEvent): void {
		if (!e.ctrlKey && !e.metaKey && !e.shiftKey) bring();
	}
	export function open(): void {
		bring();
		void goto(resolve(pagePath(page)));
	}
</script>

<section class="flex h-full min-w-0 flex-col gap-2" aria-label={t('search.all.page')} data-found-on>
	<header class="flex min-h-8 items-center gap-2">
		<h2 class="flex min-w-0 items-baseline gap-2">
			<!-- What can be closed stands beside "Replace in …", which names the volume already. -->
			{#if !onclose}<span class="truncate text-sm font-medium">{titleOf(volume)}</span>{/if}
			<span
				class={[
					'whitespace-nowrap tabular-nums',
					onclose ? 'text-sm font-medium' : 'text-muted-foreground text-xs',
				]}>{t('page.number', { n: numberOf(page) })}</span
			>
		</h2>
		<Button
			size="sm"
			class="ml-auto"
			href={resolve(pagePath(page))}
			{onclick}
			data-action="open-found">{t('search.all.open')}<ArrowRight class="size-4" /></Button
		>
		{#if onclose}
			<Button variant="secondary" size="sm" onclick={onclose} data-action="replace-hide"
				>{t('replace.hide')}</Button
			>
		{/if}
	</header>
	<div class="border-border relative min-h-0 flex-1 overflow-hidden rounded-lg border">
		<DriftingInk />
		<PageStage
			bind:this={stage}
			{page}
			picture={page.imageUrl}
			error={page.imageError}
			{focus}
			shown={shownOn([], new Set())}
			look={look.markLook}
			wording={stageWording()}
			nameOf={blockName}
			found={marked}
			onretry={() => {
				reading.picturesAway?.tryNow();
				return library.show(page);
			}}
			onshown={toBest}
		/>
	</div>
</section>
