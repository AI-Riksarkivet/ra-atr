<script lang="ts">
	// Tags for many pages at once: what to look for, how far it has come, and what is suggested by then.
	import { onMount } from 'svelte';
	import { Button } from '@ui-kit/core/button';
	import { Progress } from '@ui-kit/core/progress';
	import { BookUser, Square, TextSearch } from '@lucide/svelte';
	import { LEARNED_KINDS, TAGGER_SIZE } from '@ra-atr/reading';
	import { amountOf, megabytes } from '#lib/amounts.ts';
	import { leftInWords } from '#lib/engine/time-left.ts';
	import { getLocale, t } from '#lib/i18n.svelte.ts';
	import { edits } from '#lib/library/edits.svelte.ts';
	import type { Volume } from '#lib/library/library.svelte.ts';
	import { volumeActions } from '#lib/shell/volume-actions.svelte.ts';
	import { suggestions } from '#lib/tagger/suggestions.svelte.ts';
	import { tagRun } from '#lib/tagger/tag-run.svelte.ts';
	import type { ImageDocument } from '#lib/types.ts';
	import { tip } from '#lib/ui/tips/index.ts';
	import LookFor from './LookFor.svelte';
	import { nextWith, openSuggested } from './suggested-pages.ts';
	import { lookedFor } from './tags.svelte.ts';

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

	onMount(() => void suggestions.check());
</script>

<div
	{id}
	class="border-sidebar-border bg-sidebar flex shrink-0 flex-col gap-2 border-b px-3 py-2 text-xs"
	role="group"
	aria-label={t('tags')}
	data-gallery-tags
>
	<div class="flex min-h-8 flex-wrap items-center gap-x-4 gap-y-2">
		<LookFor disabled={run !== null} />
		{#if run}
			<div class="flex min-w-72 flex-1 items-center gap-2">
				<p class="text-muted-foreground whitespace-nowrap tabular-nums" role="status">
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
					class="max-w-64 flex-1"
					aria-label={t(percent !== null ? 'tags.suggest.fetching' : 'tags.suggest.looking')}
				/>
				<Button
					variant="secondary"
					size="sm"
					onclick={() => tagRun.stop()}
					data-action="suggest-stop"
					><Square data-icon="inline-start" fill="currentColor" />{t('read.stop')}</Button
				>
			</div>
		{:else}
			<Button
				variant={left.size > 0 ? 'outline' : 'default'}
				size="sm"
				disabled={todo.length === 0 || lookedFor.chosen.length === 0 || tagRun.now !== null}
				onclick={() => tagRun.start(volume, todo, lookedFor.chosen)}
				data-action="suggest-pages"
				><TextSearch data-icon="inline-start" />{todo.length > 0
					? amountOf('tags.suggest.pages', todo.length)
					: t('tags.suggest')}</Button
			>
			<p class="text-muted-foreground min-w-0 flex-1" role={failed ? 'alert' : undefined}>
				{#if failed}{t(`tags.suggest.${failed}`)}{:else if !hasText}{t(
						'tags.suggest.pages.unread',
					)}{:else if todo.length === 0 && lookedFor.chosen.length > 0}{t('tags.suggest.pages.done')}{:else}{t(
						'tags.suggest.pages.how',
					)}
					{#if picked.length > 0}{t('tags.suggest.pages.picked')}{/if}
					{#if lookedFor.chosen.some((kind) => !LEARNED_KINDS.includes(kind))}{t('tags.suggest.own')}{/if}
					{#if !suggestions.isHere}<!-- Its room is kept until that is known: the pictures below must not move. -->
						<span class={suggestions.isHere === null ? 'invisible' : ''}
							>{t('tags.suggest.fetch', { size: megabytes(TAGGER_SIZE, getLocale()) })}</span
						>{/if}{/if}
			</p>
		{/if}
		<Button
			variant="ghost"
			size="sm"
			class="ml-auto shrink-0"
			onclick={() => volumeActions.ask('tags', volume)}
			data-action="tag-index"><BookUser data-icon="inline-start" />{t('tags.index')}</Button
		>
	</div>
	<!-- Also before there is any: the pictures below are not to move when the first one comes. -->
	{#if first || run}
		<div class="border-border flex items-center gap-2 border-t pt-2" data-suggested>
			<p class="mr-2 font-medium" role="status">
				{t('tags.suggest.pages.left', {
					suggestions: amountOf('tags.suggest', total),
					pages: amountOf('pages', left.size),
				})}
			</p>
			<Button
				size="sm"
				disabled={!first}
				onclick={() => first && openSuggested(first, left.get(first) ?? [], false)}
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
</div>
