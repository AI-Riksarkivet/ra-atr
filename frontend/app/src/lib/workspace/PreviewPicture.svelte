<script lang="ts">
	// A picture of the page as it stands in the file: its room is there at once, and it comes when it has been cut out.
	import type { DocumentPart } from '@ra-atr/document';
	import type { ImageDocument } from '#lib/types.ts';
	import { pagePictures } from './pdf-pages.ts';

	let { page, part }: { page: ImageDocument; part: DocumentPart & { kind: 'picture' } } = $props();

	let src = $state<string>();

	$effect(() => {
		let address: string | undefined;
		let isGone = false;
		void pagePictures(page, [part.rect]).then((pictures) => {
			if (pictures && !isGone) src = address = URL.createObjectURL(pictures[0]);
		});
		return () => {
			isGone = true;
			src = undefined;
			if (address) URL.revokeObjectURL(address);
		};
	});
</script>

<div
	class="bg-muted mb-2"
	style:width="{100 * part.share}%"
	style:aspect-ratio="{part.rect.w} / {part.rect.h}"
	data-export-picture
>
	{#if src}<img {src} alt={part.label} class="size-full" />{/if}
</div>
