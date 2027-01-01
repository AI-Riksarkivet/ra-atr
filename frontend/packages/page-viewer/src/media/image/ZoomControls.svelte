<script lang="ts">
	// The zoom cluster that floats over a canvas (bottom right): zoom out, the scale, zoom in, fit and, for a picture,
	// actual size. It drives whatever view it is handed: the player's viewer, the labeling canvas, the atlas or the graph.
	import type { Snippet } from 'svelte';
	import { ZoomIn, ZoomOut } from '@lucide/svelte';
	import { Button } from '@ui-kit/core/button';
	import { cn } from '@ui-kit/core/utils';
	import type { ZoomWording } from '#lib/wording.ts';
	import type { Zoomable } from './zoom.ts';

	let {
		target,
		wording,
		keys = true,
		class: className,
		before,
		children,
	}: {
		target: Zoomable;
		wording: ZoomWording;
		/** Whether the picture's zoom keys (+ − 0 1) are its own where it is, so each button names its key; on a
		 *  recording's frame those keys move in time, and the buttons name none. */
		keys?: boolean;
		class?: string;
		/** What the holder has of its own before these, and after them. */
		before?: Snippet;
		children?: Snippet;
	} = $props();

	const key = (k: string): string | undefined => (keys ? k : undefined);

	const percent = $derived(`${Math.round(target.scale * 100)}%`);
</script>

<div
	class={cn(
		'border-border bg-card/90 text-card-foreground pointer-events-auto absolute right-2 bottom-2 z-10 flex max-w-[calc(100%-1rem)] flex-wrap items-center justify-end gap-0.5 rounded-lg border p-1 shadow-sm backdrop-blur',
		className,
	)}
	role="toolbar"
	data-glide
	aria-label={wording.controls}
	data-testid="zoom-controls"
	data-over-canvas
>
	{@render before?.()}
	<Button
		variant="ghost"
		size="icon-xs"
		aria-keyshortcuts={key('-')}
		aria-label={wording.out}
		onclick={() => target.zoomOut()}
	>
		<ZoomOut class="size-4" />
	</Button>
	<output
		class="text-muted-foreground min-w-11 text-center text-xs tabular-nums max-sm:hidden @max-[26rem]/stage:hidden"
		aria-label={wording.level}
		data-testid="zoom-level">{percent}</output
	>
	<Button
		variant="ghost"
		size="icon-xs"
		aria-keyshortcuts={key('Plus')}
		aria-label={wording.in}
		onclick={() => target.zoomIn()}
	>
		<ZoomIn class="size-4" />
	</Button>
	<div class="bg-border mx-0.5 h-4 w-px" aria-hidden="true"></div>
	<!-- In words, as the next: an icon for it is the same as that for the full screen. -->
	<Button
		variant="ghost"
		size="xs"
		class="px-1.5 text-xs"
		aria-keyshortcuts={key('0')}
		{...{ 'aria-description': wording.fitAbout }}
		onclick={() => target.resetView()}
		data-action="fit"
	>
		{wording.fit}
	</Button>
	{#if target.actualSize}
		<Button
			variant="ghost"
			size="xs"
			class="px-1.5 text-xs tabular-nums max-sm:hidden"
			aria-keyshortcuts={key('1')}
			{...{ 'aria-description': wording.actual }}
			onclick={() => target.actualSize?.()}
		>
			1:1
		</Button>
	{/if}
	{@render children?.()}
</div>
