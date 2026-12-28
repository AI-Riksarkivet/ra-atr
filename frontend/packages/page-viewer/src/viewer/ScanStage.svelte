<script lang="ts" module>
	import type { Rect } from '@ra-atr/document';
	import type { FrameWording } from './Frame.svelte';

	/**
	 * How a scan is made into pages: cut in two from its top to its bottom, or cropped to a frame; null for neither. In
	 * shares of its width and height.
	 */
	export type ScanMark = { cut: number } | { crop: Rect } | null;

	/** What the marks are called, in the language of the app that shows them. */
	export interface ScanWording extends FrameWording {
		cut: string;
	}
</script>

<script lang="ts">
	// A scan while a person says which pages it is made into: its picture, and over it the line that it is cut at or the
	// frame that is kept of it. Both are moved with the pointer or, once they have the focus, with the arrow keys. A
	// frame is also drawn anew, by a drag outside of it.
	import { on } from 'svelte/events';
	import { untrack, type Snippet } from 'svelte';
	import { Spinner } from '@ui-kit/core/spinner';
	import type { Point } from '@ra-atr/document';
	import { acquireGpu } from '#lib/gpu/core/host.ts';
	import ImageStage from '#lib/media/image/ImageStage.svelte';
	import type { ImageView } from '#lib/media/image/ImageView.ts';
	import type { StageWording } from '#lib/wording.ts';
	import { follow } from './follow.ts';
	import Frame from './Frame.svelte';
	import { frameBetween, holdsPoint, movedBy, SHARES, within } from './frame.ts';
	import Handle from './Handle.svelte';

	let {
		picture,
		label,
		mark,
		names,
		words,
		wording,
		onmark,
		children,
	}: {
		/** The address of the scan's picture; '' while it is fetched. */
		picture: string;
		label: string;
		mark: ScanMark;
		/** What the pages on the two sides of a cut are called. */
		names: readonly [left: string, right: string];
		words: ScanWording;
		wording: StageWording;
		onmark: (mark: ScanMark) => void;
		/** Floats over the stage. */
		children?: Snippet;
	} = $props();

	let image = $state.raw<ImageView | null>(null);
	let view = $state.raw({ zoom: 1, panX: 0, panY: 0 });
	let shownUrl = $state('');
	let failed = $state<string | null>(null);

	// A scan that is being turned leaves the last picture on the stage, under the cover.
	let lastUrl = '';
	const url = $derived.by(() => (lastUrl = picture || lastUrl));
	const covered = $derived(picture === '' || shownUrl !== picture);

	const crop = $derived(mark && 'crop' in mark ? mark.crop : null);
	const cropping = $derived(crop !== null);

	/** Where the pointer is on the scan, in shares; outside of it below 0 or above 1. */
	function shareAt(view: ImageView, e: PointerEvent): Point {
		const box = view.pointerTarget.getBoundingClientRect();
		return {
			x: (e.clientX - box.left - view.panX) / view.zoom / view.imageWidth,
			y: (e.clientY - box.top - view.panY) / view.zoom / view.imageHeight,
		};
	}

	/**
	 * Follow the pointer that was pressed on `from`. `move` gives the mark for how far it has come; the one that was there
	 * comes back where the person thinks better of it.
	 */
	function pull(
		e: PointerEvent,
		from: HTMLElement,
		move: (by: Point, start: Point) => ScanMark,
	): void {
		const stage = image;
		if (!stage || e.button !== 0 || !e.isPrimary) return;
		const [before, start] = [mark, shareAt(stage, e)];
		follow(e, from, {
			onmove: (e) => {
				const at = shareAt(stage, e);
				onmark(move({ x: at.x - start.x, y: at.y - start.y }, start));
			},
			onend: (isMeant) => {
				if (!isMeant) onmark(before);
			},
		});
	}

	const cutAt = (at: number): ScanMark => ({
		cut: within(at, SHARES.least, 1 - SHARES.least),
	});

	function pullingCut(e: PointerEvent & { currentTarget: HTMLElement }): void {
		if (!mark || !('cut' in mark)) return;
		const { cut: from } = mark;
		pull(e, e.currentTarget, (by) => cutAt(from + by.x));
	}

	// A press on the picture itself moves the frame that is under it, or draws a new one.
	$effect(() => {
		const stage = image;
		if (!stage || !cropping) return;
		const target = stage.pointerTarget;
		return untrack(() => {
			const offs = [
				on(target, 'pointerdown', (e) => {
					const frame = crop;
					if (!frame) return;
					const inside = holdsPoint(frame, shareAt(stage, e));
					pull(e, target, (by, start) => {
						if (inside) return { crop: movedBy(frame, by, SHARES) };
						const drawn = frameBetween(start, { x: start.x + by.x, y: start.y + by.y }, SHARES);
						return { crop: drawn ?? frame };
					});
				}),
				on(target, 'pointermove', (e) => {
					if (e.buttons === 0 && crop)
						target.style.cursor = holdsPoint(crop, shareAt(stage, e)) ? 'move' : 'crosshair';
				}),
			];
			return () => {
				for (const off of offs) off();
				target.style.cursor = '';
			};
		});
	});

	export const zoomIn = (): void => image?.zoomIn();
	export const zoomOut = (): void => image?.zoomOut();
	export const fit = (): void => image?.resetView();
	export const actualSize = (): void => image?.actualSize();

	/** Without a GPU device the scan is drawn in 2D. */
	let flat = $state<boolean | null>(null);
	acquireGpu().then((gpu) => (flat = 'reason' in gpu));

	/** The device was lost, and no other came: the scan is put on a stage that needs none. */
	function drawFlat(): void {
		shownUrl = '';
		flat = true;
	}
</script>

<div class="relative h-full min-h-0 w-full" data-testid="scan-stage">
	{#if url !== '' && flat !== null}
		{#key flat}
			<ImageStage
				{url}
				{label}
				{wording}
				keyboard
				fitPadding={24}
				{flat}
				canPan={() => !cropping}
				onready={({ image: view }) => {
					image = view;
					return () => (image = null);
				}}
				onshown={(next) => {
					shownUrl = next;
					failed = null;
				}}
				onerror={({ kind, message }) => {
					if (kind === 'gpu') drawFlat();
					else failed = message;
				}}
				onviewport={() => {
					const now = untrack(() => image);
					if (now) view = { zoom: now.zoom, panX: now.panX, panY: now.panY };
				}}
			>
				{#if image && mark && !covered}
					{const { zoom, panX, panY } = $derived(view.zoom === 1 && !view.panX ? image : view)}
					<div class="pointer-events-none absolute inset-0 z-10 overflow-hidden">
						<div
							class="absolute top-0 left-0"
							style:width="{image.imageWidth * zoom}px"
							style:height="{image.imageHeight * zoom}px"
							style:transform="translate({panX}px, {panY}px)"
							data-testid="scan-marks"
						>
							{#if 'cut' in mark}
								{const { cut } = $derived(mark)}
								{#each names as name, i (i)}
									<span
										class="bg-card/90 text-card-foreground border-border absolute top-2 -translate-x-1/2 rounded-sm border px-2 py-1 text-xs whitespace-nowrap shadow-sm"
										style:left="{100 * (i === 0 ? cut / 2 : (1 + cut) / 2)}%">{name}</span
									>
								{/each}
								<Handle
									label={words.cut}
									at={cut}
									across
									says={words.at}
									class="inset-y-0 w-7 -translate-x-1/2 cursor-ew-resize"
									onpointerdown={pullingCut}
									onstep={(by) => onmark(cutAt(cut + by * SHARES.step))}
								>
									<span
										class="bg-primary absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 shadow-[0_0_0_1px_var(--background)]"
									></span>
									<span
										class="border-background bg-primary absolute top-1/2 left-1/2 h-10 w-3 -translate-1/2 rounded-full border-2"
									></span>
								</Handle>
							{:else}
								{const stage = $derived(image)}
								<!-- What is left out lies in the shade. -->
								<Frame
									frame={mark.crop}
									room={SHARES}
									{words}
									pointAt={(e) => shareAt(stage, e)}
									class="border-2 border-(--frame) [--frame:var(--primary)] [box-shadow:0_0_0_1px_var(--background),0_0_0_200vmax_color-mix(in_oklab,var(--background)_70%,transparent)]"
									onpull={(crop) => onmark({ crop })}
									data-testid="scan-frame"
								/>
							{/if}
						</div>
					</div>
				{/if}
			</ImageStage>
		{/key}
	{/if}

	{#if failed}
		<div
			class="bg-background text-muted-foreground absolute inset-0 z-20 flex items-center justify-center p-6 text-center text-sm"
			role="alert"
		>
			{wording.failed}. {failed}
		</div>
	{:else if covered}
		<div class="bg-background absolute inset-0 z-10 flex items-center justify-center">
			<Spinner size="lg" label={picture === '' ? wording.fetching : wording.opening} />
		</div>
	{/if}

	{@render children?.()}
</div>
