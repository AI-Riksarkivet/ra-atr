<script lang="ts" module>
	import type { StatusMarkTone } from '@ui-kit/core/status-mark';
	import type { PageStatus } from '#lib/engine/reading.svelte.ts';

	export const TONES: Readonly<Record<Exclude<PageStatus, 'reading'>, StatusMarkTone>> = {
		unread: 'neutral',
		cover: 'neutral',
		waiting: 'accent',
		read: 'success',
		partly: 'warning',
		failed: 'destructive',
	};
</script>

<script lang="ts">
	// Where a page stands: not read, left out, waiting, being read, read, read in part, or failed.
	import { Spinner } from '@ui-kit/core/spinner';
	import { StatusMark } from '@ui-kit/core/status-mark';
	import { reading } from '#lib/engine/reading.svelte.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import type { ImageDocument } from '#lib/types.ts';
	import { tip } from '#lib/ui/tips/index.ts';

	let {
		page,
		named = false,
	}: {
		page: ImageDocument;
		/** With the word beside it where that is one of a few among many: a cover, or a page that did not come out whole. */
		named?: boolean;
	} = $props();

	const RARE: readonly PageStatus[] = ['cover', 'partly', 'failed'];

	const status = $derived(reading.statusOf(page));
	const word = $derived(t(`page.status.${status}`));
	const isSaid = $derived(named && RARE.includes(status));
</script>

<span class="inline-flex min-w-0 items-center gap-1.5" data-page-status={status}>
	<!-- It is small to point at. -->
	<span class="-m-1.5 inline-flex p-1.5" {...tip(word)}>
		{#if status === 'reading'}
			<Spinner size="sm" label={word} />
		{:else}
			<StatusMark tone={TONES[status]} size="sm" label={word} />
		{/if}
	</span>
	{#if isSaid}<span class="truncate @max-[10rem]/scan:hidden" aria-hidden="true">{word}</span>{/if}
</span>
