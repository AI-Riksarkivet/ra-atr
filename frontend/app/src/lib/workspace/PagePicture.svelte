<script lang="ts">
	// A small picture of a page, whole, and what was read on it sketched over it. It takes the page's own shape within the
	// room there is.
	import { untrack, type Snippet } from 'svelte';
	import type { ClassValue } from 'svelte/elements';
	import { BlockSketch } from '@ra-atr/page-viewer/light';
	import { cn } from '@ui-kit/core/utils';
	import { wholeOf, type Part } from '@ra-atr/document';
	import { reading } from '#lib/engine/reading.svelte.ts';
	import { library } from '#lib/library/library.svelte.ts';
	import { shapeOf } from '#lib/scans/pages.ts';
	import NoPicture from '#lib/scans/NoPicture.svelte';
	import PartPicture from '#lib/scans/PartPicture.svelte';
	import { scans } from '#lib/scans/scans.svelte.ts';
	import { sharperCopy } from '#lib/scans/sharper.svelte.ts';
	import type { ImageDocument, Rect } from '#lib/types.ts';
	import { look } from './look.svelte.ts';

	let {
		page,
		height,
		share = 1,
		high = 0,
		plain = false,
		found,
		class: className,
		children,
	}: {
		page: ImageDocument;
		/** In rem, where there is the width for it. Without one it fills the size container that it stands in. */
		height?: number;
		/** Of the width there is: the narrower of two that stand side by side takes less, so that both are as high. */
		share?: number;
		/** About how high it is drawn, in pixels, while it can be seen: it is as sharp then as that takes. */
		high?: number;
		/** Without the sketch. */
		plain?: boolean;
		/** Where on the page something was found that is searched for: drawn also where the blocks are not. */
		found?: readonly Rect[];
		class?: ClassValue;
		/** Lies over the picture. */
		children?: Snippet;
	} = $props();

	const WHOLE: Part = wholeOf({ width: 1, height: 1 });

	/** Of the picture itself, once it is here: an archive's list can be wrong about a page. */
	let measured = $state<number | null>(null);
	const ratio = $derived((!page.part && measured) || (shapeOf(page) ?? 0.72));
	const width = $derived(
		height === undefined
			? `min(${100 * share}cqw, ${100 * ratio}cqh)`
			: `min(${100 * share}%, ${height * ratio}rem)`,
	);

	// It is in view: its scan is made into its pages, as that is wanted now.
	$effect(() => {
		void scans.automatic;
		if (measured) untrack(() => void scans.see(page));
	});

	// It is in view before its small picture is made, which takes long for all of a folder.
	$effect(() => {
		if (high === 0 || page.thumbUrl || page.imageError) return;
		const given = new AbortController();
		untrack(() => library.hurry(page, given.signal));
		return () => given.abort();
	});

	const sharper = sharperCopy(() => ({ page, high }));
</script>

<span
	class={cn('bg-muted relative mx-auto block max-w-full overflow-hidden', className)}
	style:width
	style:aspect-ratio={ratio}
>
	{#if page.thumbUrl}
		<PartPicture
			src={sharper.src ?? page.thumbUrl}
			part={page.part ?? WHOLE}
			again={reading.picturesAway}
			onload={({ width, height }) => (measured = width / height)}
		/>
	{:else if page.imageError}
		<NoPicture />
	{/if}
	{#if !plain}
		<BlockSketch
			page={{ groups: look.sketch ? page.groups : [], imageSize: page.imageSize }}
			look={look.markLook}
			{found}
		/>
	{/if}
	{@render children?.()}
</span>
