<script lang="ts">
	// The part of a scan that is a page, upright, out of the scan's small picture. It fills a box of the page's own shape.
	import type { Part, Size } from '@ra-atr/document';
	import NoPicture from './NoPicture.svelte';

	let {
		src,
		part,
		again,
		onload,
	}: {
		src: string;
		part: Part;
		/** Where this changes, a picture that did not come may come now. */
		again?: unknown;
		/** The scan's picture is here, which has this size. */
		onload?: (size: Size) => void;
	} = $props();

	const { rect, turn, scan, outline } = $derived(part);
	const clip = $derived(
		outline &&
			`polygon(evenodd, ${outline
				.map(({ x, y }) => `${(100 * (x - rect.x)) / rect.w}% ${(100 * (y - rect.y)) / rect.h}%`)
				.join()})`,
	);
	const lies = $derived(turn % 180 !== 0);

	/** The address that no picture came from. */
	let failed = $derived.by<string | null>(() => {
		void again;
		return null;
	});
</script>

{#if failed === src}
	<NoPicture />
{:else}
	<!-- As the part lies on the scan, and then turned. -->
	<span
		class="absolute top-1/2 left-1/2 overflow-hidden"
		style:width="{lies ? (100 * rect.w) / rect.h : 100}%"
		style:height="{lies ? (100 * rect.h) / rect.w : 100}%"
		style:transform="translate(-50%, -50%) rotate({turn}deg)"
		style:clip-path={clip}
	>
		<img
			{src}
			alt=""
			draggable="false"
			loading="lazy"
			decoding="async"
			crossorigin="anonymous"
			class="absolute max-w-none"
			style:width="{(100 * scan.width) / rect.w}%"
			style:height="{(100 * scan.height) / rect.h}%"
			style:left="{(-100 * rect.x) / rect.w}%"
			style:top="{(-100 * rect.y) / rect.h}%"
			onload={({ currentTarget }) => {
				const { naturalWidth: width, naturalHeight: height } = currentTarget as HTMLImageElement;
				onload?.({ width, height });
			}}
			onerror={() => (failed = src)}
		/>
	</span>
{/if}
