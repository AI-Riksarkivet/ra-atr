<script lang="ts">
	// While a page is read: its picture where one is at hand, and that the reading goes on.
	import { Button } from '@ui-kit/core/button';
	import { Skeleton } from '@ui-kit/core/skeleton';
	import { Spinner } from '@ui-kit/core/spinner';
	import { pageThumbUrl, pictureIdIn } from '@ra-atr/reading';
	import type { Chat } from './chat.svelte.ts';
	import type { Asked } from './session.svelte.ts';

	let {
		chat,
		asked,
		news,
		onstop,
	}: {
		chat: Chat;
		asked: Asked;
		news: string | null;
		onstop: () => void;
	} = $props();

	const words = $derived(chat.words);

	/** High enough for a window of twice the pixels. */
	const HEIGHT = 880;
	const named = $derived(pictureIdIn(asked.source));
	const scan = $derived(asked.scan ?? named?.page);
	const address = $derived(
		asked.picture?.address ?? (named && scan ? pageThumbUrl(named.id, scan, HEIGHT) : null),
	);
	/** The chat does not let the app show it, or there is none. */
	let isHidden = $state(false);
	const written = $derived(Number.parseInt(news ?? '', 10) || 0);
	/** How long the lines are that stand for the text. */
	const LINES = [92, 84, 96, 70, 88, 94, 62, 90, 78, 95, 83, 48];
</script>

<div class="border-border flex h-11 shrink-0 items-center gap-3 border-b px-3">
	<span aria-hidden="true" class="contents"><Spinner size="sm" label={words.reading} /></span>
	<p class="min-w-0 truncate text-sm" aria-live="polite">
		{words.reading}
		{asked.source}{#if scan && !named?.page}, {words.scanNumber(scan).toLowerCase()}{/if}
	</p>
	{#if written > 0}
		<span class="text-muted-foreground shrink-0 text-xs tabular-nums max-sm:hidden"
			>{words.written(written)}</span
		>
	{/if}
	{#if chat.asks}
		<Button variant="ghost" size="sm" class="ml-auto" onclick={onstop} data-action="stop"
			>{words.stop}</Button
		>
	{/if}
</div>
<div class="flex min-h-0 flex-1 max-sm:flex-col">
	<div class="bg-background grid min-h-0 min-w-0 flex-1 place-items-center p-3">
		{#if address && !isHidden}
			<img
				src={address}
				alt=""
				class="size-full min-h-0 object-contain"
				draggable="false"
				onerror={() => (isHidden = true)}
			/>
		{/if}
	</div>
	<div
		class="border-border flex min-h-0 min-w-0 flex-1 flex-col gap-4 overflow-hidden p-4 max-sm:border-t sm:border-l"
		aria-hidden="true"
	>
		{#each LINES as width, i (i)}
			<Skeleton class="h-2.5 shrink-0" style="width: {width}%" />
		{/each}
	</div>
</div>
