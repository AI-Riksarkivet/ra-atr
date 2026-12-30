<script lang="ts">
	// Tags for many pages at once: what to look for, how far it has come, and what is suggested by then.
	import { onMount } from 'svelte';
	import { Button } from '@ui-kit/core/button';
	import { Progress } from '@ui-kit/core/progress';
	import { BookUser, TextSearch } from '@lucide/svelte';
	import { TAGGER_SIZE } from '@ra-atr/reading';
	import { amountOf, megabytes } from '#lib/amounts.ts';
	import { leftInWords } from '#lib/engine/time-left.ts';
	import { getLocale, t } from '#lib/i18n.svelte.ts';
	import { edits } from '#lib/library/edits.svelte.ts';
	import type { Volume } from '#lib/library/library.svelte.ts';
	import { volumeActions } from '#lib/shell/volume-actions.svelte.ts';
	import { suggestions } from '#lib/tagger/suggestions.svelte.ts';
	import { tagRun } from '#lib/tagger/tag-run.svelte.ts';
	import type { ImageDocument } from '#lib/types.ts';
	import { opensDown } from '#lib/ui/opens.ts';
	import { tip } from '#lib/ui/tips/index.ts';
	import LookFor from './LookFor.svelte';
	import { nextWith, openSuggested } from './suggested-pages.ts';
	import { lookedFor } from './tags.svelte.ts';
	import StopIcon from '#lib/ui/StopIcon.svelte';

	let {
		id,
		volume,
		picked,
	}: {
		id: string;
		volume: Volume;
		/** The pages that the person has picked; all of the volume's where there are none. */
		picked: readonly ImageDocument[];
	} = $props();

	const pages = $derived(picked.length > 0 ? picked : volume.pages);
	const run = $derived(tagRun.now?.volume === volume ? tagRun.now : null);
	const todo = $derived(tagRun.pagesFor(pages, lookedFor.chosen));
	const hasText = $derived(tagRun.hasText(pages));
	const failed = $derived(tagRun.failedIn(volume));
	const left = $derived(suggestions.left(pages));
	const total = $derived([...left.values()].reduce((sum, { length }) => sum + length, 0));
	const first = $derived(nextWith(left, volume.pages));
	/** How much of the model has come, while it is downloaded. */
	const percent = $derived.by(() => {
		const asked = run && suggestions.of(run.page);
		return asked && typeof asked === 'object' ? asked.percent : null;
	});

	/** What stands in the way, or that there is nothing left to do. */
	const said = $derived.by(() => {
		if (failed) return t(`tags.suggest.${failed}`);
		if (!hasText) return t('tags.suggest.pages.unread');
		return todo.length === 0 && lookedFor.chosen.length > 0 ? t('tags.suggest.pages.done') : null;
	});
	const how = $derived(
		[
			t('tags.suggest.pages.how'),
			picked.length > 0 && t('tags.suggest.pages.picked'),
			suggestions.isHere === false &&
				t('tags.suggest.fetch', { size: megabytes(TAGGER_SIZE, getLocale()) }),
		]
			.filter(Boolean)
			.join(' '),
	);

	onMount(() => void suggestions.check());
</script>

<div
	{id}
	transition:opensDown
	class="border-sidebar-border bg-sidebar flex min-h-11 shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-b px-2 py-1 text-xs"
	role="group"
	aria-label={t('tags')}
	data-gallery-tags
>
	<LookFor disabled={run !== null} />
	{#if run}
		<p class="text-muted-foreground pl-1 whitespace-nowrap tabular-nums" role="status">
			{#if percent !== null}{t('tags.suggest.fetching')}, {percent} %{:else}{t(
					'tags.suggest.pages.at',
					{
						n: run.at,
						total:
							run.of,
					},
				)}{#if run.left !== null}, {leftInWords(run.left)}{/if}{/if}
		</p>
		<Progress
			value={percent ?? (100 * (run.at - 1)) / run.of}
			class="w-32"
			aria-label={t(percent !== null ? 'tags.suggest.fetching' : 'tags.suggest.looking')}
		/>
		<Button variant="secondary" size="sm" onclick={() => tagRun.stop()} data-action="suggest-stop"
			><StopIcon data-icon="inline-start" />{t('read.stop')}</Button
		>
	{:else}
		<Button
			variant="outline"
			size="sm"
			disabled={todo.length === 0 || lookedFor.chosen.length === 0 || tagRun.now !== null}
			{...tip(how)}
			onclick={() => tagRun.start(volume, todo, lookedFor.chosen)}
			data-action="suggest-pages"
			><TextSearch data-icon="inline-start" />{todo.length > 0
				? amountOf('tags.suggest.pages', todo.length)
				: t('tags.suggest')}</Button
		>
		{#if said}
			<p class="text-muted-foreground min-w-0 pl-1" role={failed ? 'alert' : undefined}>{said}</p>
		{/if}
	{/if}
	{#if first}
		<div class="border-border ml-1 flex items-center gap-2 border-l pl-3" data-suggested>
			<p class="font-medium whitespace-nowrap" role="status">
				{t('tags.suggest.pages.left', {
					suggestions: amountOf('tags.suggest', total),
					pages: amountOf('pages', left.size),
				})}
			</p>
			<Button
				size="sm"
				onclick={() => openSuggested(first, left.get(first) ?? [], false)}
				data-action="suggestions-begin">{t('tags.suggest.begin')}</Button
			>
			<Button
				variant="outline"
				size="sm"
				disabled={run !== null}
				{...tip(t('tags.suggest.pages.all.how'))}
				onclick={() => edits.tagPages(volume.id, left)}
				data-action="suggestions-all">{t('tags.suggest.all')}</Button
			>
		</div>
	{/if}
	<Button
		variant="ghost"
		size="sm"
		class="ml-auto shrink-0"
		{...tip(t('tags.index'))}
		onclick={() => volumeActions.ask('tags', volume)}
		data-action="tag-index"><BookUser data-icon="inline-start" />{t('tags.index.short')}</Button
	>
</div>
