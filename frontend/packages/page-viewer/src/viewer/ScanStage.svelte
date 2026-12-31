<script lang="ts" module>
	import type { Point, Rect } from '@ra-atr/document';
	import type { FrameWording } from './Frame.svelte';

	/**
	 * How a scan is made into pages: cut in two from its top to its bottom, or cropped to a frame; null for neither. In
	 * shares of its width and height. `foot`: where a cut ends at the bottom, if it is not upright.
	 * `corners`: those of what is kept, where each is moved by itself.
	 */
	export type ScanMark =
		| { cut: number; foot?: number }
		| { crop: Rect; corners?: readonly Point[] }
		| null;

	/** What the marks are called, in the language of the app that shows them. */
	export interface ScanWording extends FrameWording {
		cut: string;
		/** The upper and the lower end of the cut. */
		ends: readonly [head: string, foot: string];
		/** A corner that is moved by itself, counted from 1, and where it is in percent. */
		corner: (n: number, x: number, y: number) => string;
		/** What the square between two such corners is for. */
		between: string;
	}
</script>

<script lang="ts">
	// A scan while a person says which pages it is made into: its picture, and over it the line that it is cut at or the
	// frame that is kept of it. Both are moved with the pointer or, once they have the focus, with the arrow keys. A
	// frame is also drawn anew, by a drag outside of it.
	import { on } from 'svelte/events';
	import { untrack, type Snippet } from 'svelte';
	import { Spinner } from '@ui-kit/core/spinner';
	import { acquireGpu } from '#lib/gpu/core/host.ts';
	import ImageStage from '#lib/media/image/ImageStage.svelte';
	import type { ImageView } from '#lib/media/image/ImageView.ts';
	import type { StageWording } from '#lib/wording.ts';
	import { follow } from './follow.ts';
	import Corners from './Corners.svelte';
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
		oncorners,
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
		/** The corners of what is kept were moved. */
		oncorners: (corners: Point[]) => void;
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

	const corners = $derived(mark && 'crop' in mark ? mark.corners : undefined);
	const crop = $derived(mark && 'crop' in mark && !corners ? mark.crop : null);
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

	/** A cut between these two ends. */
	function cutAt(head: number, foot: number): ScanMark {
		const [cut, end] = [head, foot].map((at) => within(at, SHARES.least, 1 - SHARES.least));
		return cut === end ? { cut: cut! } : { cut: cut!, foot: end! };
	}
	/** The whole cut moved, which leans as it did. */
	function cutMoved([head, foot]: readonly [number, number], by: number): ScanMark {
		const [least, most] = [Math.min(head, foot), Math.max(head, foot)];
		const far = within(by, SHARES.least - least, 1 - SHARES.least - most);
		return cutAt(head + far, foot + far);
	}
	/** One end of it moved, the upper (0) or the lower one. It becomes upright where it is all but that. */
	function endMoved([head, foot]: readonly [number, number], end: number, by: number): ScanMark {
		const [stays, at] = end === 0 ? [foot, head + by] : [head, foot + by];
		const to = Math.abs(at - stays) < SHARES.step / 2 ? stays : at;
		return end === 0 ? cutAt(to, stays) : cutAt(stays, to);
	}

	function pullingCut(e: PointerEvent & { currentTarget: HTMLElement }): void {
		if (!mark || !('cut' in mark)) return;
		const from = [mark.cut, mark.foot ?? mark.cut] as const;
		pull(e, e.currentTarget, (by) => cutMoved(from, by.x));
	}

	function pullingEnd(e: PointerEvent & { currentTarget: HTMLElement }, end: number): void {
		if (!mark || !('cut' in mark)) return;
		const from = [mark.cut, mark.foot ?? mark.cut] as const;
		pull(e, e.currentTarget, (by) => endMoved(from, end, by.x));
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
								{const foot = $derived(mark.foot ?? mark.cut)}
								{const middle = $derived((cut + foot) / 2)}
								{const lean = $derived(
									Math.atan2((foot - cut) * image.imageWidth, image.imageHeight) * (180 / Math.PI),
								)}
								{#each names as name, i (i)}
									<span
										class="bg-card/90 text-card-foreground border-border absolute top-2 -translate-x-1/2 rounded-sm border px-2 py-1 text-xs whitespace-nowrap shadow-sm"
										style:left="{100 * (i === 0 ? cut / 2 : (1 + cut) / 2)}%">{name}</span
									>
								{/each}
								<Handle
									label={words.cut}
									at={middle}
									across
									skew={lean}
									says={words.at}
									class="inset-y-0 w-7 -translate-x-1/2 cursor-ew-resize"
									onpointerdown={pullingCut}
									onstep={(by) => onmark(cutMoved([cut, foot], by * SHARES.step))}
								>
									<span
										class="bg-primary absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 shadow-[0_0_0_1px_var(--background)]"
									></span>
									<span
										class="border-background bg-primary absolute top-1/2 left-1/2 h-10 w-3 -translate-1/2 rounded-xs border-2"
									></span>
								</Handle>
								{#each [cut, foot] as at, end (end)}
									<Handle
										label={words.ends[end]!}
										{at}
										across
										says={words.at}
										class={[
											'size-7 -translate-x-1/2 cursor-ew-resize',
											end === 0 ? '-top-3.5' : '-bottom-3.5',
										]}
										onpointerdown={(e) => pullingEnd(e, end)}
										onstep={(by) => onmark(endMoved([cut, foot], end, by * SHARES.step))}
									>
										<span
											class="border-background bg-primary absolute top-1/2 left-1/2 size-3 -translate-1/2 rounded-xs border-2"
										></span>
									</Handle>
								{/each}
							{:else if corners}
								{const stage = $derived(image)}
								<Corners
									{corners}
									size={{ width: image.imageWidth * zoom, height: image.imageHeight * zoom }}
									says={words.corner}
									between={words.between}
									pointAt={(e) => shareAt(stage, e)}
									onpull={oncorners}
								/>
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
