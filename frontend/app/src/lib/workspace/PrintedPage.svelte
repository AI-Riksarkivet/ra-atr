<script lang="ts">
	// The page on paper: its picture on one sheet and its text after it. The stage is a canvas, which prints empty.
	import { pageText } from '@ra-atr/document';
	import type { ImageDocument } from '#lib/types.ts';

	let { page }: { page: ImageDocument } = $props();
	const text = $derived(pageText(page));
</script>

<div class="hidden print:block">
	{#if page.imageUrl}
		<img src={page.imageUrl} alt={page.name} class="mx-auto max-h-[95vh] max-w-full" />
	{/if}
	{#if text}
		<p class="mt-4 break-before-page text-sm leading-6 whitespace-pre-wrap">{text}</p>
	{/if}
</div>
