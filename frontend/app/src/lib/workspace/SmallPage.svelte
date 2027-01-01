<script lang="ts">
	// The small picture of a page, as large and in the same place as the page itself will be on the stage: something to look
	// at while the sharp one is on its way.
	import { wholeOf } from '@ra-atr/document';
	import PartPicture from '#lib/scans/PartPicture.svelte';
	import { shapeOf } from '#lib/scans/pages.ts';
	import type { ImageDocument } from '#lib/types.ts';

	let { page }: { page: ImageDocument } = $props();

	const part = $derived(page.part ?? (page.imageSize ? wholeOf(page.imageSize) : null));
	const shape = $derived(shapeOf(page));
</script>

{#if page.thumbUrl && part && shape}
	<!-- With the edge round it that the stage leaves (`fitPadding`), and the row under it for its buttons. -->
	<div
		class="absolute inset-4 bottom-14 flex items-center justify-center [container-type:size]"
		data-small-page
	>
		<span
			class="relative block overflow-hidden"
			style:width="min(100cqw, {100 * shape}cqh)"
			style:aspect-ratio={shape}><PartPicture src={page.thumbUrl} {part} /></span
		>
	</div>
{/if}
