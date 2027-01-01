<script lang="ts" module>
	import { STAGE_KEYS } from '../media-keys.ts';
	import { pressed } from '#lib/shell/shortcuts.svelte.ts';
	import type { FrameMeter } from '#lib/gpu/frame.ts';
	import type { ImageView, ViewportBounds } from './ImageView.ts';
	import type { PictureStage } from './picture.ts';
	import { FlatPicture } from '#lib/viewer/flat-picture.ts';

	/** The stage a layer draws over, the picture loaded and fitted: the picture's renderer, whose layers draw over the
	 *  picture by its contract (`picture.ts` `StageLayer`, `picture.addLayer`); the view, its gestures and the element
	 *  that takes the pointer (`image`); and the performance readout's meter, which a layer counts what it draws into
	 *  (null while the readout is off). */
	export interface ImageStageContext {
		picture: PictureStage | FlatPicture;
		image: ImageView;
		meter: FrameMeter | null;
	}

	/** Why the stage shows no picture: no WebGPU device to be had (the stage says so itself, with a Try again), or the
	 *  picture did not load. */
	export type ImageStageFailure = { kind: 'gpu' | 'load'; message: string };

	export type { ViewportBounds };
</script>

<script lang="ts">
	// The shared still viewer: the picture drawn by the workbench's own renderer on the app's GPU device
	// (`picture.ts`), fitted to the box it is laid out in, zoomed (wheel, trackpad pinch, two-finger touch, the controls,
	// the keyboard) and panned (drag, the keyboard). It is read-only; a layer that draws over the picture (the labeling
	// canvas) is handed the stage in `onready` and reads the view through `onviewport`.
	//
	// One canvas, one pass: the picture and every layer over it drawn on the app's one device (`picture.ts`), under a
	// plain element that takes the pointer (`image-stage-pointer`). No device to be had (none in this browser, or one
	// that failed to start) is said on the stage beside a Try again that asks for the app's device again
	// (`#lib/gpu/core/host.ts`), and through `onerror`.
	//
	// `data-fitted` is the size, in CSS pixels, the picture was last fitted to. While it differs from the box the
	// stage is laid out in, a resize is still on its way to the view, and a point read off the box is not yet the
	// picture's. `data-picture` is the picture's own size on screen now, in CSS pixels, as zoom and fit leave it.
	// `data-natural` and `data-drawn` are the picture's own size and the size its texture holds; when the second is
	// smaller (a picture past the GPU's limit or the stage's memory bound) the stage says both. `aria-busy` is on while
	// a picture is loading.
	import { resizeObserverIn } from '#lib/element-size.ts';
	import { onMount, untrack, type Snippet } from 'svelte';
	import { on } from 'svelte/events';
	import { Button } from '@ui-kit/core/button';
	import { perfMeter } from '#lib/gpu/perf.ts';
	import PerfReadout from '#lib/gpu/PerfReadout.svelte';
	import type { StageWording } from '#lib/wording.ts';
	import { ImageView as View } from './ImageView.ts';
	import { PictureStage as Picture, type PictureSize } from './picture.ts';
	import ZoomControls from './ZoomControls.svelte';
	import type { Zoomable } from './zoom.ts';

	let {
		url = '',
		video = null,
		frames = false,
		label,
		canPan,
		keyboard = false,
		controls = true,
		fitPadding = 0,
		onready,
		onerror,
		onviewport,
		onshown,
		flat = false,
		perfName = 'image stage',
		perfRebuilds = false,
		wording,
		beforeZoom,
		besideZoom,
		children,
	}: {
		/** The picture's address: a signed link, which serves without a token. */
		url?: string;
		/** A video to show instead of a picture: its frames are the picture (`ImageView.attachVideo`), and its holder
		 *  draws each one it presents through the stage `onready` hands over (`image.showVideoFrame`). */
		video?: HTMLVideoElement | null;
		/** A film whose frames its holder decodes itself (`#lib/media/video`): the holder attaches them to the stage
		 *  `onready` hands over (`image.attachFrames`) and draws them from the slots it fills (`picture.frameSlot`,
		 *  `image.showFrame`). */
		frames?: boolean;
		/** The picture's accessible name; without one the stage is decoration of a region that names itself. */
		label?: string;
		/** Whether a drag pans now; always, unless a layer over the stage takes the pointer for its own gestures. */
		canPan?: () => boolean;
		/** The zoom and pan keys on the focused stage: `+` `-` `0` `1`, and the arrows while the picture overflows. */
		keyboard?: boolean;
		/** Whether the stage draws its own zoom controls. */
		controls?: boolean;
		/** The margin, in CSS pixels, a fitted picture keeps from the stage's edges. */
		fitPadding?: number;
		/** Once the first picture is loaded and fitted. What it returns runs before the stage is torn down. */
		onready?: (stage: ImageStageContext) => (() => void) | void;
		onerror?: (failure: ImageStageFailure) => void;
		onviewport?: (bounds: ViewportBounds) => void;
		/** The picture at `url` is loaded, fitted and drawn: the first, and each one after it in the same stage. */
		onshown?: (url: string) => void;
		/** Draw on a 2D canvas, for a browser without WebGPU (`#lib/viewer/flat-picture.ts`). Read once, at mount. */
		flat?: boolean;
		/** What the performance readout names this stage (`perf=1`): the labeling canvas names itself. */
		perfName?: string;
		/** Whether the readout counts the frames the layers over the stage build their shapes again for: the labeling
		 *  canvas's do, from its first frame, before its layers are over it. */
		perfRebuilds?: boolean;
		/** What the stage says. */
		wording: StageWording;
		/** Buttons of the holder's own, in the box of the zoom controls. */
		beforeZoom?: Snippet;
		besideZoom?: Snippet;
		/** Drawn over the stage, inside its box. */
		children?: Snippet;
	} = $props();

	// State only so the performance panel reads it once it is bound; nothing else here reacts to it.
	let containerEl = $state<HTMLDivElement>()!;
	let pointerEl: HTMLDivElement;
	let pictureEl: HTMLCanvasElement;
	let sized = $state<PictureSize | null>(null);
	const smaller = $derived(
		sized !== null && (sized.drawnWidth !== sized.width || sized.drawnHeight !== sized.height),
	);
	/** No device to be had: the reason, said on the stage beside a Try again. */
	let refusal = $state<string | null>(null);
	let stage: Picture | FlatPicture | null = null;
	let fitted = $state<string | null>(null);
	let onScreen = $state<string | null>(null);
	let stageView = $state.raw<View | null>(null);
	let scale = $state(1);
	let loading = $state(true);
	/** The performance readout's meter, only while `perf=1` is on (`#lib/gpu/perf.ts`); null adds nothing. */
	const meter = perfMeter(
		untrack(() => perfName),
		untrack(() => ({ rebuilds: perfRebuilds })),
	);

	const zoom: Zoomable = {
		get scale() {
			return scale;
		},
		zoomIn: () => stageView?.zoomIn(),
		zoomOut: () => stageView?.zoomOut(),
		resetView: () => stageView?.resetView(),
		actualSize: () => stageView?.actualSize(),
	};

	/** The picture asked for last: a load that finishes after another was asked for is not reported. */
	let wanted = '';
	/** Hands the stage over, once: with the first picture that is there, which another may have been asked for before. */
	let handOver = (): void => {};

	async function show(image: View, next: string): Promise<void> {
		wanted = next;
		loading = true;
		try {
			await image.load(next);
			if (wanted !== next) return;
			loading = false;
			// In this order: who is told that the first picture is there may want it moved at once.
			handOver();
			onshown?.(next);
		} catch (err) {
			if (wanted !== next) return;
			loading = false;
			onerror?.({ kind: 'load', message: err instanceof Error ? err.message : String(err) });
		}
	}

	onMount(() => {
		let destroyed = false;
		let reported = false;
		/** A picture that did not load is said once. */
		const failed = (message: string): void => {
			if (destroyed || reported) return;
			reported = true;
			onerror?.({ kind: 'load', message });
		};
		const picture = flat
			? new FlatPicture(pictureEl)
			: new Picture(pictureEl, {
					meter,
					refused: (reason) => {
						if (destroyed) return;
						refusal = reason;
						onerror?.({ kind: 'gpu', message: reason });
					},
					// A device that came, by this stage's Try again or another canvas's: what it said of the refusal no longer
					// stands.
					ready: () => {
						if (!destroyed) refusal = null;
					},
				});
		stage = picture;
		picture.onSized = (size) => (sized = size);
		picture.onFailed = failed;
		let layerCleanup: (() => void) | void = undefined;

		const { width, height } = containerEl.getBoundingClientRect();
		picture.resize(Math.max(width, 1), Math.max(height, 1));
		const image = new View(pointerEl, picture);
		// A resize refits the picture while the person has not yet moved the view themselves: the panels around the
		// stage settle after the first fit, and a picture fitted to the first size would sit off centre. Once they pan or
		// zoom, a resize keeps their zoom.
		const resizeObs = resizeObserverIn(containerEl, (entries) => {
			if (destroyed) return;
			const entry = entries[0];
			if (!entry) return;
			const { width: w, height: h } = entry.contentRect;
			if (w > 0 && h > 0) {
				picture.resize(w, h);
				image.resized();
			}
		});
		resizeObs.observe(containerEl);
		// WebKit shows nothing of a canvas that was left out on paper until it is drawn again.
		const unprinted = on(window, 'afterprint', () => image.redraw());

		image.meter = meter;
		image.fitPadding = fitPadding;
		if (controls) image.foot = DOCK;
		if (canPan) image.canPan = canPan;
		image.onFit = (w, h) => (fitted = `${w}x${h}`);
		image.onViewportChange = (bounds) => {
			scale = image.scale;
			onScreen = `${Math.round(image.imageWidth * scale)}x${Math.round(image.imageHeight * scale)}`;
			onviewport?.(bounds);
		};
		stageView = image;
		handOver = () => {
			handOver = () => {};
			if (!destroyed) layerCleanup = onready?.({ picture, image, meter });
		};

		// The first picture, on the device there is or the first that comes (a refused one waits for a Try again), then
		// the layers over it.
		async function start(): Promise<void> {
			if (video) {
				try {
					await image.attachVideo(video);
				} catch (err) {
					failed(err instanceof Error ? err.message : String(err));
					return;
				}
				loading = false;
				handOver();
			} else if (frames) {
				loading = false;
				handOver();
			} else await show(image, url);
		}
		start().catch((err: unknown) => {
			if (destroyed) return;
			failed(`the viewer could not start: ${err instanceof Error ? err.message : String(err)}`);
		});

		return () => {
			destroyed = true;
			resizeObs.disconnect();
			unprinted();
			layerCleanup?.();
			image.destroy();
			picture.close();
			stage = null;
			stageView = null;
			meter?.dispose();
		};
	});

	/** Ask for the app's device again: the stage, and every other canvas waiting for one, is set up on the one that comes,
	 *  or the refusal is said again. */
	function retry(): void {
		refusal = null;
		stage?.retry();
	}

	// A new picture in the same stage (the next page of a document): the GPU device and the view's box are kept.
	let shownUrl = '';
	$effect(() => {
		const next = url;
		const image = stageView;
		if (image === null || video || frames) return;
		if (shownUrl === '') {
			shownUrl = next;
			return;
		}
		if (next === shownUrl) return;
		shownUrl = next;
		void show(image, next);
	});

	/** So high are the zoom controls, with the room under them. */
	const DOCK = 40;
	const PAN_STEP = 48;
	const ARROWS: Record<string, [number, number]> = {
		ArrowLeft: [1, 0],
		ArrowRight: [-1, 0],
		ArrowUp: [0, 1],
		ArrowDown: [0, -1],
	};

	function onkeydown(e: KeyboardEvent): void {
		const image = stageView;
		// What floats over the picture takes its own keys first.
		if (!keyboard || image === null || e.defaultPrevented) return;
		if (e.ctrlKey || e.metaKey || e.altKey) return;
		const arrow = ARROWS[e.key];
		if (arrow) {
			// At the fit there is nowhere to pan, and the arrows are left to what holds the stage (the next page).
			if (!image.overflows) return;
			const step = e.shiftKey ? PAN_STEP * 4 : PAN_STEP;
			image.panBy(arrow[0] * step, arrow[1] * step);
		} else if (pressed(e, STAGE_KEYS.zoomIn)) image.zoomIn();
		else if (pressed(e, STAGE_KEYS.zoomOut)) image.zoomOut();
		else if (pressed(e, STAGE_KEYS.fit)) image.resetView();
		else if (pressed(e, STAGE_KEYS.actual)) image.actualSize();
		else return;
		e.preventDefault();
		e.stopPropagation();
	}
</script>

<!-- The stage: a group that takes its own keys when the holder asks for them, holding the picture (named as an image,
     its canvas hidden), and the zoom controls, which float over its lower edge. A picture that is seen whole keeps clear of them. -->
<div class="relative h-full w-full">
	<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
	<div
		bind:this={containerEl}
		class="focus-visible:ring-ring relative h-full w-full overflow-hidden outline-none focus-visible:ring-2 focus-visible:ring-inset"
		role={keyboard ? 'group' : undefined}
		aria-label={keyboard ? label : undefined}
		aria-roledescription={keyboard ? wording.viewer : undefined}
		aria-busy={loading}
		tabindex={keyboard ? 0 : undefined}
		data-testid="image-stage"
		data-fitted={fitted}
		data-picture={onScreen}
		data-natural={sized ? `${sized.width}x${sized.height}` : null}
		data-drawn={sized ? `${sized.drawnWidth}x${sized.drawnHeight}` : null}
		{onkeydown}
	>
		<div class="absolute inset-0" role={label ? 'img' : undefined} aria-label={label}>
			<canvas
				bind:this={pictureEl}
				class="absolute inset-0 block h-full w-full"
				aria-hidden="true"
				data-testid="image-stage-picture"
			></canvas>
			<!-- What takes the pointer over the picture: the view's gestures and a layer's tools (`ImageView`). It is never
		     selected text: a double-click on it selects none, and a press on it starts no drag of text selected over the
		     stage, a drag the browser would take the pointer for (a pointercancel and no release). -->
			<div
				bind:this={pointerEl}
				class="absolute inset-0 cursor-grab select-none"
				aria-hidden="true"
				data-testid="image-stage-pointer"
			></div>
		</div>
		{@render children?.()}
		<!-- Always in the page, so a refusal said into it is announced. -->
		<p class="sr-only" role="status">
			{refusal === null ? '' : `${refusal}. ${wording.drawnWithGpu}`}
		</p>
		{#if refusal !== null}
			<div
				class="bg-background/95 absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 p-6 text-center"
				data-testid="image-stage-refused"
			>
				<p class="text-muted-foreground text-sm">
					{refusal}. {wording.drawnWithGpu}
				</p>
				<Button variant="secondary" size="sm" onclick={retry}>{wording.tryAgain}</Button>
			</div>
		{/if}
		{#if smaller && sized}
			<!-- Top left: what is drawn is smaller than the picture, and by how much. -->
			<p
				class="bg-card/85 text-muted-foreground absolute top-2 left-2 z-20 rounded-sm px-2 py-1 text-xs tabular-nums"
				role="status"
				data-testid="image-stage-smaller"
			>
				{wording.shownSmaller(
					`${sized.drawnWidth} × ${sized.drawnHeight}`,
					`${sized.width} × ${sized.height}`,
				)}
			</p>
		{/if}
		{#if meter && stageView !== null}
			<!-- Top right: the zoom controls float along the bottom. -->
			<PerfReadout {meter} within={containerEl} class="absolute top-2 right-2 z-20" />
		{/if}
	</div>
	{#if controls}
		<!-- The picture's keys work here too. Beside them the picture can be taken hold of. -->
		<div
			class="pointer-events-none absolute inset-x-2 bottom-2 z-10 flex justify-center"
			role="presentation"
			{onkeydown}
		>
			{#if stageView !== null}
				<ZoomControls
					target={zoom}
					keys={keyboard}
					wording={wording.zoom}
					before={beforeZoom}
					children={besideZoom}
					class="pointer-events-auto bg-popover/95 max-w-full justify-center rounded-lg p-0.5 shadow-(--dock-shadow,var(--shadow-elevated))"
				/>
			{/if}
		</div>
	{/if}
</div>
