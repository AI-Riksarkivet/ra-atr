<script lang="ts" module>
	import type { StatusMarkTone } from '@ui-kit/core/status-mark';
	import type { PageStatus } from '#lib/engine/reading.svelte.ts';

	export const TONES: Readonly<Record<Exclude<PageStatus, 'reading'>, StatusMarkTone>> = {
		unread: 'neutral',
		cover: 'neutral',
		empty: 'neutral',
		waiting: 'accent',
		read: 'success',
		checked: 'success',
		partly: 'warning',
		failed: 'destructive',
		noPicture: 'destructive',
	};
</script>

<script lang="ts">
	// Where a page stands: not read, left out, waiting, being read, read, checked by a person, read in part, failed, or without a picture.
	import { Spinner } from '@ui-kit/core/spinner';
	import { StatusMark } from '@ui-kit/core/status-mark';
	import { Check } from '@lucide/svelte';
	import { failureInWords } from '#lib/engine/failure-in-words.ts';
	import { reading } from '#lib/engine/reading.svelte.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import type { ImageDocument } from '#lib/types.ts';
	import { tip } from '#lib/ui/tips/index.ts';

	let {
		page,
		named = false,
	}: {
		page: ImageDocument;
		/** With the word beside it, but where that says nothing new: of a page that was read, or waits for it. */
		named?: boolean;
	} = $props();

	const SAID: readonly PageStatus[] = [
		'cover',
		'empty',
		'checked',
		'partly',
		'failed',
		'noPicture',
	];

	const status = $derived(reading.statusOf(page));
	const word = $derived(t(`page.status.${status}`));
	/** While it waits, or is read again, what came in the way before is of the past. */
	const why = $derived.by(() => {
		if (status === 'noPicture') return page.imageError ?? '';
		return status === 'failed' || status === 'partly' ? failureInWords(page) : '';
	});
	const isSaid = $derived(named && SAID.includes(status));
</script>

<span class="inline-flex min-w-0 items-center gap-1.5" data-page-status={status}>
	<!-- It is small to point at. -->
	<span class="-m-1.5 inline-flex p-1.5" {...tip(why ? `${word}: ${why}` : word)}>
		{#if status === 'reading'}
			<Spinner size="sm" label={word} />
		{:else if status === 'checked'}
			<!-- As large as the others' room is, with their margin. -->
			<Check class="text-success -m-0.75 size-3" strokeWidth={3} aria-hidden="true" />
			<span class="sr-only">{word}</span>
		{:else}
			<StatusMark tone={TONES[status]} size="sm" label={word} />
		{/if}
	</span>
	{#if isSaid}<span class="truncate @max-[10rem]/scan:hidden" aria-hidden="true">{word}</span>{/if}
</span>
