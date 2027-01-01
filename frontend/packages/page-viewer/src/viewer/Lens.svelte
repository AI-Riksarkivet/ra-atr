<script lang="ts">
	// A magnifying glass over the page: the scan itself, nearer, without what is drawn on it. It goes with the pointer, and
	// what is pressed is the page under it.
	import type { Attachment } from 'svelte/attachments';
	import type { Point } from '@ra-atr/document';
	import type { ImageView } from '#lib/media/image/ImageView.ts';
	import { cssFilter, type Adjust } from './flat-picture.ts';
	import { underLens } from './lens.ts';
	import type { View } from './view.ts';

	let {
		image,
		view,
		at,
		adjust,
	}: {
		image: ImageView;
		view: View;
		/** Of the stage, where its middle is. */
		at: Point;
		adjust: Adjust;
	} = $props();

	/** Wide, as a line of writing is. */
	const GLASS = { width: 280, height: 168 };

	const draw: Attachment<HTMLCanvasElement> = (canvas) => {
		const still = image.imageElement;
		const pen = canvas.getContext('2d');
		if (!still || !pen) return;
		const sharp = devicePixelRatio;
		const [width, height] = [Math.round(GLASS.width * sharp), Math.round(GLASS.height * sharp)];
		if (canvas.width !== width || canvas.height !== height)
			Object.assign(canvas, { width, height });
		const { x, y, w, h } = underLens(at, GLASS, view);
		pen.clearRect(0, 0, width, height);
		pen.imageSmoothingQuality = 'high';
		pen.drawImage(still, x, y, w, h, 0, 0, width, height);
	};
</script>

<div
	class="bg-background pointer-events-none absolute top-0 left-0 z-30 overflow-hidden rounded-lg shadow-[inset_0_0_0_1.5px_oklch(1_0_0/0.85),0_0_0_1px_oklch(0_0_0/0.35),0_16px_36px_-8px_oklch(0_0_0/0.5)]"
	style:width="{GLASS.width}px"
	style:height="{GLASS.height}px"
	style:translate="{at.x - GLASS.width / 2}px {at.y - GLASS.height / 2}px"
	aria-hidden="true"
	data-testid="lens"
>
	<canvas class="relative -z-1 block size-full" style:filter={cssFilter(adjust)} {@attach draw}
	></canvas>
	<!-- In place of the pointer's arrow. The computer draws that by itself, a little before any page can follow: beside it
	     the glass would always come late. -->
	<span
		class="absolute top-1/2 left-1/2 size-3.5 -translate-1/2 bg-[linear-gradient(var(--primary),var(--primary)),linear-gradient(var(--primary),var(--primary))] bg-size-[100%_1.5px,1.5px_100%] bg-center bg-no-repeat drop-shadow-[0_0_1px_white]"
	></span>
</div>
