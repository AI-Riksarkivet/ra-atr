<script lang="ts">
	// A page where there is no room for all of it: its text as wide as the frame that it stands in, from where it begins.
	import { partSize, wholeOf, type Part } from '@ra-atr/document';
	import { reading } from '#lib/engine/reading.svelte.ts';
	import { shapeOf } from '#lib/scans/pages.ts';
	import PartPicture from '#lib/scans/PartPicture.svelte';
	import { sharperCopy } from '#lib/scans/sharper.svelte.ts';
	import type { ImageDocument } from '#lib/types.ts';

	let {
		page,
		sharp = false,
	}: {
		page: ImageDocument;
		/** A larger copy is made where the small one is too coarse, which takes the file that the page is in. */
		sharp?: boolean;
	} = $props();

	const WHOLE: Part = wholeOf({ width: 1, height: 1 });

	/** Of the picture itself, once it is here: an archive's list can be wrong about a page. */
	let measured = $state<number | null>(null);
	const ratio = $derived((!page.part && measured) || (shapeOf(page) ?? 0.72));
	/** Never less of a page than this, however little was read on it: a word alone would say nothing. */
	const LEAST = 0.5;
	/** How wide its text is, where the middle of that is and where it begins, in shares of the page; all of an unread one. */
	const text = $derived.by(() => {
		const size = page.part ? partSize(page.part) : page.imageSize;
		const rects = page.groups.flatMap(({ rect }) => rect ?? []);
		if (!size || rects.length === 0) return { wide: 1, middle: 0.5, top: 0 };
		const left = Math.min(...rects.map(({ x }) => x)) / size.width;
		const right = Math.max(...rects.map(({ x, w }) => x + w)) / size.width;
		const top = Math.min(...rects.map(({ y }) => y)) / size.height;
		// With a little of the paper round it.
		const wide = Math.min(1, Math.max(LEAST, right - left + 0.02));
		const middle = Math.min(1 - wide / 2, Math.max(wide / 2, (left + right) / 2));
		return { wide, middle, top: Math.max(0, top - 0.03) };
	});

	/** How high all of it would be, in pixels. */
	let high = $state(0);
	const sharper = sharperCopy(() => ({ page, high: sharp ? high : 0 }));
</script>

<span class="bg-muted relative block h-full min-w-0 flex-1 overflow-hidden [container-type:size]">
	{#if page.thumbUrl}
		<span
			bind:clientHeight={high}
			class="absolute block h-(--high)"
			style:--high="max({100 / ratio / text.wide}cqw, 100cqh)"
			style:aspect-ratio={ratio}
			style:left="calc(50cqw - {ratio * text.middle} * var(--high))"
			style:top="max({-text.top} * var(--high), 100cqh - var(--high))"
		>
			<PartPicture
				src={sharper.src ?? page.thumbUrl}
				part={page.part ?? WHOLE}
				again={reading.picturesAway}
				onload={({ width, height }) => (measured = width / height)}
			/>
		</span>
	{/if}
</span>
