<script lang="ts">
	// Over the two texts: how much of them is not alike, the way from one difference to the next, and whether the lines
	// that are the same are shown as well.
	import { Button } from '@ui-kit/core/button';
	import { ChevronDown, ChevronUp, FoldVertical, UnfoldVertical } from '@lucide/svelte';
	import type { PageTarget } from '@ra-atr/page-viewer';
	import { amountOf, percentOf } from '#lib/amounts.ts';
	import { getLocale, t } from '#lib/i18n.svelte.ts';
	import { keyOf, PAGE_KEYS } from '#lib/keys.ts';
	import type { Rect } from '#lib/types.ts';
	import { tip } from '#lib/ui/tips/index.ts';
	import { comparing } from './comparing.svelte.ts';
	import type { TextView } from './text-view.svelte.ts';

	let {
		view,
		onfollow,
	}: {
		view: TextView;
		/** Bring what was chosen into view on the page. */
		onfollow: (to: PageTarget | Rect | null) => void;
	} = $props();

	const STEPS = [
		{ by: -1, Icon: ChevronUp, label: 'compare.before', key: PAGE_KEYS.beforeApart },
		{ by: 1, Icon: ChevronDown, label: 'compare.next', key: PAGE_KEYS.nextApart },
	] as const;

	const compared = $derived(view.compared);
	const { isWhole } = $derived(comparing);
	const Fold = $derived(isWhole ? FoldVertical : UnfoldVertical);
</script>

{#if compared}
	{const { count, total, share } = $derived(compared)}
	<span
		class="truncate text-sm font-medium tabular-nums"
		{...count > 0 &&
			tip(
				t('compare.share.about', {
					letters: percentOf(share.letters),
					words: percentOf(share.words),
				}),
			)}
		data-compare-amount
	>
		{#if count === 0}
			{t(compared.isMoved ? 'compare.moved' : 'compare.same')}
		{:else}
			<span class="@max-[46rem]/text:hidden"
				>{amountOf('compare.lines', count, { total: total.toLocaleString(getLocale()) })}</span
			><span class="@min-[46rem]/text:hidden">{amountOf('compare.few', count)}</span><span
				class="text-muted-foreground font-normal @max-[60rem]/text:hidden"
				>{` · ${t('compare.share', { share: percentOf(share.letters) })}`}</span
			>
		{/if}
	</span>
	{#if count > 0}
		<span class="ml-1 flex shrink-0">
			{#each STEPS as { by, Icon, label, key } (by)}
				<Button
					variant="ghost"
					size="icon-sm"
					aria-label={t(label)}
					aria-keyshortcuts={keyOf(key)}
					data-action={by > 0 ? 'next-apart' : 'before-apart'}
					onclick={() => onfollow(view.stepApart(by))}><Icon /></Button
				>
			{/each}
		</span>
		<Button
			variant="secondary"
			size="sm"
			class="@max-[41rem]/text:w-7 @max-[41rem]/text:px-0"
			data-action="whole"
			onclick={() => compared.showWhole(!isWhole)}
			><Fold /><span class="@max-[41rem]/text:sr-only"
				>{t(isWhole ? 'compare.only' : 'compare.all')}</span
			></Button
		>
	{/if}
{/if}
