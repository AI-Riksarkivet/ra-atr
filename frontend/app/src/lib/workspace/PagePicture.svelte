<script lang="ts">
	// A small picture of a page, whole, and what was read on it sketched over it. It takes the page's own shape within the
	// room there is.
	import { untrack } from 'svelte';
	import type { ClassValue } from 'svelte/elements';
	import { BlockSketch } from '@ra-atr/page-viewer/light';
	import { cn } from '@ui-kit/core/utils';
	import { partSize, wholeOf, type Part } from '@ra-atr/document';
	import { reading } from '#lib/engine/reading.svelte.ts';
	import { library } from '#lib/library/library.svelte.ts';
	import { copyFor } from '#lib/library/pictures.ts';
	import { shapeOf } from '#lib/scans/pages.ts';
	import NoPicture from '#lib/scans/NoPicture.svelte';
	import PartPicture from '#lib/scans/PartPicture.svelte';
	import { scans } from '#lib/scans/scans.svelte.ts';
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

	/** How high a copy of the scan has to be to look sharp here; null: its small picture will do. */
	const wanted = $derived.by(() => {
		const { part } = page;
		return copyFor(high * devicePixelRatio * (part ? part.scan.height / partSize(part).height : 1));
	});
	let sharper = $state<string | null>(null);
	$effect(() => {
		if (wanted === null) {
			sharper = null;
			return;
		}
		const given = new AbortController();
		const copy = untrack(() => library.largerPicture(page, wanted, given.signal));
		void copy.then(async (its) => {
			if (its && (await isDrawable(its.src)) && !given.signal.aborted) sharper = its.src;
		});
		return () => {
			given.abort();
			void copy.then((its) => its?.free());
		};
	});

	/** Have it here before it takes the place of the small one, which would go away until then. */
	async function isDrawable(src: string): Promise<boolean> {
		const picture = new Image();
		picture.crossOrigin = 'anonymous';
		picture.src = src;
		return picture.decode().then(
			() => true,
			() => false,
		);
	}
</script>

<span
	class={cn('bg-muted relative mx-auto block max-w-full overflow-hidden', className)}
	style:width
	style:aspect-ratio={ratio}
>
	{#if page.thumbUrl}
		<PartPicture
			src={sharper ?? page.thumbUrl}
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
</span>
