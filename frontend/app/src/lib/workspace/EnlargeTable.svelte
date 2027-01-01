<script lang="ts">
	// Gives a table the window to itself. Where the table is in doubt it says so, and is the way to look into it.
	import { Button } from '@ui-kit/core/button';
	import { Maximize2, TriangleAlert } from '@lucide/svelte';
	import { t } from '#lib/i18n.svelte.ts';
	import { tip } from '#lib/ui/tips/index.ts';
	import { doubtInWords } from './fit-in-words.ts';
	import { largeTable } from './large-table.svelte.ts';
	import type { TextView } from './text-view.svelte.ts';

	let {
		view,
		block,
		class: className,
		beside = false,
		tabindex,
		key,
	}: {
		view: TextView;
		block: string;
		class?: string;
		/** It stands beside the block's name: in a narrow panel it is its icon alone. */
		beside?: boolean;
		tabindex?: number;
		/** The key that does the same, where it would take this table. */
		key?: string;
	} = $props();

	const doubt = $derived(doubtInWords(view.fits.get(block)));
</script>

<Button
	variant="secondary"
	size="xs"
	class={className}
	{tabindex}
	aria-keyshortcuts={key}
	{...tip(doubt ?? t('table.enlarge.about'))}
	id="enlarge-{block}"
	data-action="enlarge-table"
	onclick={() => largeTable.open(view, block)}
	>{#if doubt}<TriangleAlert class="text-warning" />{:else}<Maximize2 />{/if}<span
		class={beside ? '@max-md/text:sr-only' : undefined}>{t(
			doubt
				? 'table.check'
				: 'table.enlarge',
		)}</span
	></Button
>
