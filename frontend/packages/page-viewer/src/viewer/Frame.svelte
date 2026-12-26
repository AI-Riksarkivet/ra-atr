<script lang="ts" module>
	import type { Edge } from './frame.ts';

	/** What the edges are called, in the language of the app that shows them. */
	export interface FrameWording {
		edges: Readonly<Record<Edge, string>>;
		/** Where one of them is, in percent of the way across the picture or down it. */
		at: (percent: number) => string;
	}
</script>

<script lang="ts">
	// A frame on a picture, to be pulled at: by an edge or a corner with the pointer, by an edge with the arrow keys once
	// it has the focus. It stands in an element as large as the picture is drawn.
	import type { ClassValue } from 'svelte/elements';
	import type { Point, Rect } from '@ra-atr/document';
	import { EDGES, edgesOf, withEdges, type Room } from './frame.ts';
	import { follow } from './follow.ts';
	import Handle from './Handle.svelte';

	let {
		frame,
		room,
		words,
		pointAt,
		small = false,
		class: className,
		onpull,
		onlet,
		onclick,
		...rest
	}: {
		frame: Rect;
		room: Room;
		words: FrameWording;
		/** Where a pointer is on the picture, in what the room is measured in. */
		pointAt: (e: PointerEvent) => Point;
		/** So small on the screen that there is no room in it for the grips of its edges. */
		small?: boolean;
		class?: ClassValue;
		/** It is pulled at, and would be this. */
		onpull: (frame: Rect) => void;
		/** It is let go of; `isMeant`: it is to stay as it is now. */
		onlet?: (isMeant: boolean) => void;
		/** It was pressed and not pulled at. */
		onclick?: (e: MouseEvent) => void;
		'data-testid'?: string;
	} = $props();

	const CORNERS = [
		['left', 'top', 'cursor-nwse-resize'],
		['right', 'top', 'cursor-nesw-resize'],
		['left', 'bottom', 'cursor-nesw-resize'],
		['right', 'bottom', 'cursor-nwse-resize'],
	] as const;

	const isAcross = (edge: Edge): boolean => edge === 'left' || edge === 'right';
	const lengthOf = (edge: Edge): number => (isAcross(edge) ? room.width : room.height);

	/** What a press on an edge or a corner moves: those edges. */
	const pulling =
		(...edges: Edge[]) =>
		(e: PointerEvent & { currentTarget: HTMLElement }) => {
			if (e.button !== 0 || !e.isPrimary) return;
			const [before, start] = [frame, pointAt(e)];
			const from = edgesOf(before);
			follow(e, e.currentTarget, {
				onmove: (e) => {
					const { x, y } = pointAt(e);
					const to = (edge: Edge) => from[edge] + (isAcross(edge) ? x - start.x : y - start.y);
					onpull(
						withEdges(before, Object.fromEntries(edges.map((edge) => [edge, to(edge)])), room),
					);
				},
				onend: (isMeant) => {
					if (!isMeant) onpull(before);
					onlet?.(isMeant);
				},
			});
		};
</script>

{#snippet grip()}
	<span
		class={[
			'border-background absolute top-1/2 left-1/2 -translate-1/2 rounded-full border-2 bg-(--frame)',
			small ? 'size-2.5' : 'size-3',
		]}
	></span>
{/snippet}

<div
	{...rest}
	class={['absolute', className]}
	style:left="{(100 * frame.x) / room.width}%"
	style:top="{(100 * frame.y) / room.height}%"
	style:width="{(100 * frame.w) / room.width}%"
	style:height="{(100 * frame.h) / room.height}%"
>
	{#each EDGES as edge (edge)}
		{const across = $derived(isAcross(edge))}
		<Handle
			label={words.edges[edge]}
			at={edgesOf(frame)[edge] / lengthOf(edge)}
			{across}
			place={edge === 'right' || edge === 'bottom' ? 1 : 0}
			says={words.at}
			class={across
				? 'inset-y-1.5 w-3 -translate-x-1/2 cursor-ew-resize pointer-coarse:w-6'
				: 'inset-x-1.5 h-3 -translate-y-1/2 cursor-ns-resize pointer-coarse:h-6'}
			onpointerdown={pulling(edge)}
			{onclick}
			onstep={(by) =>
				onpull(withEdges(frame, { [edge]: edgesOf(frame)[edge] + by * room.step }, room))}
			onstepped={() => onlet?.(true)}
		>
			{#if !small}{@render grip()}{/if}
		</Handle>
	{/each}
	{#each CORNERS as [side, end, cursor] (`${side} ${end}`)}
		<!-- For the pointer alone: its two edges have a key each. -->
		<span
			class={[
				'pointer-events-auto absolute -translate-1/2 touch-none pointer-coarse:size-7',
				small ? 'size-4' : 'size-6',
				cursor,
			]}
			style:left="{side === 'left' ? 0 : 100}%"
			style:top="{end === 'top' ? 0 : 100}%"
			onpointerdown={pulling(side, end)}
			{onclick}
			aria-hidden="true"
			data-corner="{end} {side}">{@render grip()}</span
		>
	{/each}
</div>
