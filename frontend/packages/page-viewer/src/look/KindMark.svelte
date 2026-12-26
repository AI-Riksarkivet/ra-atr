<script lang="ts">
	// A kind of block as a small tile in the colour that it has on the page, with a picture of what it is. Of a kind that
	// is not drawn there, only the edge is.
	import { blockColour } from '#lib/viewer/block-colours.ts';
	import type { MarkLook } from '#lib/viewer/marks.ts';
	import { inkOn } from './colour.ts';
	import { kindIcon } from './kind-icons.ts';

	let { kind, areas }: { kind: string; areas: MarkLook['areas'] } = $props();

	const Icon = $derived(kindIcon(kind));
	const colour = $derived(blockColour(kind, areas));
	const isHidden = $derived(areas.hidden.includes(kind));
</script>

<span
	aria-hidden="true"
	style:background={isHidden ? undefined : colour}
	style:border-color={colour}
	style:color={isHidden ? undefined : inkOn(colour)}
	class={[
		'grid size-4.5 shrink-0 place-items-center rounded-xs border forced-color-adjust-none [&_svg]:size-3',
		isHidden && 'text-muted-foreground forced-colors:text-[CanvasText]',
	]}
>
	<Icon />
</span>
