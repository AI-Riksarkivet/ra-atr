<script lang="ts">
	// A page's blocks over a small picture of it, in the colours the stage draws them in: for a page strip and a
	// gallery, where a hundred pages are on the screen at once and none of them needs a canvas of its own. It fills the
	// picture's box, and the picture must be shown whole in it.
	import { classKey, type Page, type Rect } from '@ra-atr/document';
	import { blockColour } from './block-colours.ts';
	import { AS_DESIGNED, type MarkLook } from './marks.ts';

	let {
		page,
		look = AS_DESIGNED,
		found = [],
	}: {
		page: Pick<Page, 'groups' | 'imageSize'>;
		/** The colours of the marks, how opaque they are, and the kinds that are not drawn. */
		look?: MarkLook;
		/** Where on the page something was found that is searched for. */
		found?: readonly Rect[];
	} = $props();

	const { areas } = $derived(look);
	const marks = $derived([
		...page.groups.flatMap(({ rect, blockClass }) => {
			const kind = classKey(blockClass);
			return rect && !areas.hidden.includes(kind)
				? { rect, colour: blockColour(kind, areas), opacity: areas }
				: [];
		}),
		...found.map((rect) => ({ rect, colour: look.found.colour, opacity: look.found })),
	]);
</script>

{#if page.imageSize && marks.length > 0}
	<svg
		class="pointer-events-none absolute inset-0 size-full"
		viewBox="0 0 {page.imageSize.width} {page.imageSize.height}"
		preserveAspectRatio="none"
		aria-hidden="true"
		data-testid="block-sketch"
	>
		{#each marks as { rect, colour, opacity }, i (i)}
			<rect
				x={rect.x}
				y={rect.y}
				width={rect.w}
				height={rect.h}
				fill={colour}
				fill-opacity={opacity.fill}
				stroke={colour}
				stroke-opacity={opacity.outline}
				stroke-width="1.5"
				vector-effect="non-scaling-stroke"
			/>
		{/each}
	</svg>
{/if}
