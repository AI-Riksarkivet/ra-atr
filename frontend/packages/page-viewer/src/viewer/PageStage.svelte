<script lang="ts" module>
	import type { Snippet } from 'svelte';
	import type { Rect } from '@ra-atr/document';
	import type { FrameWording } from './Frame.svelte';
	import type { PageTarget } from './page-marks.ts';

	/** What a drag on the page does: move it, or mark a region to read. */
	export type Tool = 'hand' | 'region';

	/** What a person can do with the box that is chosen: a block's, or that of a line which has one of its own. */
	export interface Boxes {
		readonly words: FrameWording & {
			/** What moves the whole box. */
			readonly move: string;
			/** How: with the pointer and with the keys. */
			readonly how: string;
		};
		/** What it is called, in the bar over it. */
		readonly nameOf: (target: PageTarget) => string;
		/** It was given another place or size, in whole pixels of the page. */
		readonly onreshape: (target: PageTarget, rect: Rect) => void;
		/** Stands in the bar beside its name. */
		readonly actions: Snippet<[PageTarget]>;
	}
</script>

<script lang="ts">
	// A page: its picture drawn on the app's GPU device, its blocks, lines and words drawn over it in the same pass
	// (`page-marks.ts`), and the person's pointer on them. No text is written over the page: a block's name stands in a
	// chip above its box, or only its number, there or in the margin, where the name would cover the text of another, and
	// what was read is in the text beside the stage, which lights what is pointed at here and is lit from here through
	// `focus`.
	//
	// A click chooses what is under it, a double click zooms to it, or fits the page where there is nothing. The box that
	// is chosen can be pulled at, by its edges and corners, and moved by the bar that stands over it in place of its chip.
	// With the region tool a drag marks what to read; Escape lets go of it.
	import { tick, untrack } from 'svelte';
	import type { Attachment } from 'svelte/attachments';
	import { GripVertical } from '@lucide/svelte';
	import { ChipButton } from '@ui-kit/core/chip';
	import { Button } from '@ui-kit/core/button';
	import { Spinner } from '@ui-kit/core/spinner';
	import { acquireGpu } from '#lib/gpu/core/host.ts';
	import ImageStage, { type ImageStageContext } from '#lib/media/image/ImageStage.svelte';
	import type { ImageView } from '#lib/media/image/ImageView.ts';
	import type { StageWording } from '#lib/wording.ts';
	import { classKey, type LineGroup, type Looked, type Page, type Point } from '@ra-atr/document';
	import { CHIP_FONT_PX, chipWidth } from './chip-width.ts';
	import { AS_IT_IS, type Adjust } from './flat-picture.ts';
	import type { PageFocus } from './focus.svelte.ts';
	import { follow as followPointer } from './follow.ts';
	import Frame from './Frame.svelte';
	import Lens from './Lens.svelte';
	import { lookAt, seenOf } from './lens.ts';
	import { frameBetween, movedBy, onPixels, pixelsOf } from './frame.ts';
	import {
		AS_DESIGNED,
		groupArea,
		lineArea,
		pageMarks,
		Placed,
		textSize,
		wordArea,
		type Found,
		type Mark,
		type MarkLook,
		type Only,
		type Shown,
	} from './marks.ts';
	import { PageMarks, type PageHit } from './page-marks.ts';
	import {
		CHIP_GAP_PX,
		CHIP_HEIGHT_PX,
		followTo,
		placeChips,
		settled,
		viewOf,
		type Chip,
	} from './view.ts';

	let {
		page,
		picture,
		error = null,
		focus,
		shown,
		wording,
		nameOf,
		marked = [],
		only = null,
		found = [],
		looked = [],
		look = AS_DESIGNED,
		tool = 'hand',
		picking = null,
		boxes = null,
		adjust = AS_IT_IS,
		lens = false,
		status = null,
		share,
		onregion,
		onretry,
		onshown,
		beforeZoom,
		besideZoom,
		waiting,
		children,
	}: {
		page: Page;
		/** The address of the page's picture; '' while it is being fetched. */
		picture: string;
		/** Why the picture could not be fetched. */
		error?: string | null;
		focus: PageFocus;
		shown: Shown;
		wording: StageWording;
		/** What a block is called in the chip above it. */
		nameOf: (group: LineGroup) => string;
		/** Regions being read whose blocks come later, outlined until they do. */
		marked?: readonly Rect[];
		/** The part of the page that is asked for: the rest steps back. */
		only?: Only | null;
		/** Where what is searched for stands, marked as with a highlighter; what is chosen is marked as chosen. */
		found?: readonly Found[];
		/** Where the model that reads the page now has looked so far, piece by piece: it lights up there. */
		looked?: readonly Looked[];
		look?: MarkLook;
		tool?: Tool;
		/** A press picks a block, in place of choosing what lies there; those in `picked` are marked as chosen. */
		picking?: {
			readonly picked: readonly string[];
			readonly onpick: (group: string) => void;
		} | null;
		/** Null while the boxes stay as they are. */
		boxes?: Boxes | null;
		adjust?: Adjust;
		/** A magnifying glass goes with the pointer. */
		lens?: boolean;
		/** What is being done with the page now, said in the stage's corner. */
		status?: string | null;
		/** How much of that is done, from 0 to 1, where it is known. */
		share?: number | undefined;
		/** A region was marked, in page pixels, whole on the page. */
		onregion?: (rect: Rect) => void;
		/** Fetch the page's picture again after it failed. */
		onretry?: () => void;
		/** The picture of this address is on the stage now. */
		onshown?: (picture: string) => void;
		/** Buttons in the box of the zoom controls, after those. */
		beforeZoom?: Snippet;
		besideZoom?: Snippet;
		/** Stands where the picture will be until it is there. */
		waiting?: Snippet;
		/** Floats over the stage. */
		children?: Snippet;
	} = $props();

	/** A shorter drag marks nothing: it was a click. In CSS pixels. */
	const SMALLEST_DRAG = 6;

	let image = $state.raw<ImageView | null>(null);
	let layer = $state.raw<PageMarks | null>(null);
	/** The page's picture that is on the stage now; its marks wait for it. */
	let shownUrl = $state('');
	let failed = $state<string | null>(null);
	let zoom = $state(1);
	let panX = $state(0);
	let panY = $state(0);
	let marking = $state.raw<Rect | null>(null);

	// A page whose picture is not here yet leaves the last one on the stage, under the cover that says so.
	let lastUrl = '';
	const url = $derived.by(() => (lastUrl = picture || lastUrl));
	const covered = $derived(picture === '' || shownUrl !== picture);

	const marks = $derived(pageMarks(page));
	const placed = $derived(new Placed(page, marks));
	const onPage = $derived(covered ? [] : marks);

	const names = $derived(
		page.groups.flatMap((group, i) => {
			const box = groupArea(onPage, group.id);
			const number = `${i + 1}`;
			return box && !look.areas.hidden.includes(classKey(group.blockClass))
				? [{ key: group.id, name: `${number} · ${nameOf(group)}`, short: number, box }]
				: [];
		}),
	);

	/** The page's own pixels; null until its picture is there. */
	const room = $derived.by(() => {
		void shownUrl;
		return image && pixelsOf({ width: image.imageWidth, height: image.imageHeight });
	});
	const chips = $derived(
		shown.regions && room ? placeChips(names, zoom, chipWidth, room.width) : [],
	);
	const AWAY = `-100% - ${CHIP_GAP_PX}px`;
	/** How far from the corner of its box a chip stands. */
	const FROM_CORNER = {
		above: { x: '0px', y: AWAY },
		left: { x: AWAY, y: '0px' },
		right: { x: `${CHIP_GAP_PX}px`, y: '0px' },
	};
	/** Where a chip goes. The whole name of the one that is pointed at can need more room than the margin has. */
	function chipAt({ at, x, y }: Chip, isPointedAt: boolean): string {
		const from = FROM_CORNER[at];
		const across = `calc(var(--px) + ${x}px * var(--z) + ${from.x})`;
		const within = isPointedAt && at !== 'above' ? `clamp(0px, ${across}, 100cqw - 100%)` : across;
		return `translate(${within}, calc(var(--py) + ${y}px * var(--z) + ${from.y}))`;
	}
	/** The mark whose box can be pulled at. */
	const held = $derived.by((): Mark | null => {
		if (!boxes || !room || tool !== 'hand') return null;
		const { chosenGroup: group, chosenLine: line } = focus;
		const isChosen = (mark: Mark): boolean =>
			line === null
				? mark.kind === 'region' && mark.group === group
				: mark.kind === 'line' && mark.line === line && !mark.isThought;
		return onPage.find(isChosen) ?? null;
	});
	/** What a box would be if it was let go of now. */
	let pull = $state.raw<{ of: Page; key: string; rect: Rect } | null>(null);
	const pulled = $derived(pull?.of === page && pull.key === held?.key ? pull.rect : null);
	const box = $derived(pulled ?? held?.box);
	/** A line is read more often than its box is changed: it has the bar once that was done. */
	const hasBar = $derived(
		held?.kind === 'region' || !!page.lines.find(({ id }) => id === held?.line)?.reshaped,
	);

	const pullTo = (rect: Rect): void => {
		if (held) pull = { of: page, key: held.key, rect: onPixels(rect) };
	};

	/** The box is let go of, and stays where it is then. */
	function letGo(isMeant = true): void {
		const [to, mark] = [pulled, held];
		pull = null;
		if (!isMeant || !to || !mark) return;
		const { x, y, w, h } = mark.box;
		if (to.x === x && to.y === y && to.w === w && to.h === h) return;
		boxes?.onreshape({ group: mark.group, line: mark.line }, to);
	}

	function pullWhole(e: PointerEvent & { currentTarget: HTMLElement }): void {
		if (!held || !room || e.button !== 0 || !e.isPrimary) return;
		const [from, start, on] = [held.box, pointAt(e), room];
		followPointer(e, e.currentTarget, {
			onmove: (e) => {
				const { x, y } = pointAt(e);
				pullTo(movedBy(from, { x: x - start.x, y: y - start.y }, on));
			},
			onend: letGo,
		});
	}

	const WAYS: Readonly<Record<string, readonly [x: number, y: number]>> = {
		ArrowLeft: [-1, 0],
		ArrowRight: [1, 0],
		ArrowUp: [0, -1],
		ArrowDown: [0, 1],
	};

	function stepWhole(e: KeyboardEvent): void {
		const way = WAYS[e.key];
		if (!way || !box || !room) return;
		e.preventDefault();
		const by = room.step * (e.shiftKey ? 10 : 1);
		pullTo(movedBy(box, { x: way[0] * by, y: way[1] * by }, room));
	}

	$effect(() => {
		if (!image) return;
		layer?.show({
			size: { width: image.imageWidth, height: image.imageHeight },
			marks: onPage,
			placed,
			focus: {
				hoveredGroup: focus.hoveredGroup,
				hoveredLine: focus.hoveredLine,
				hoveredCell: focus.hoveredCell,
				hoveredWord: focus.hoveredWord,
				chosenGroup: focus.chosenGroup,
				chosenLine: focus.chosenLine,
				chosenCell: focus.chosenCell,
				chosenWord: focus.chosenWord,
			},
			shown: { ...shown },
			only,
			found: covered ? [] : found,
			looked: covered ? [] : looked,
			look: { ...look },
			pulled: pulled && held ? held.key : null,
		});
	});

	$effect(() => {
		layer?.outline([...(covered ? [] : marked), ...(marking ? [marking] : [])]);
	});

	$effect(() => {
		image?.setImageAdjustments(adjust.brightness, adjust.contrast, adjust.saturation);
	});

	/** Where the pointer is on the page, in page pixels. */
	function pagePoint(view: ImageView, e: { clientX: number; clientY: number }): [number, number] {
		const box = view.pointerTarget.getBoundingClientRect();
		return [
			(e.clientX - box.left - view.panX) / view.zoom,
			(e.clientY - box.top - view.panY) / view.zoom,
		];
	}

	const hitAt = (view: ImageView, e: MouseEvent): PageHit | null =>
		layer?.at(...pagePoint(view, e), view.zoom) ?? null;

	const pointAt = (e: PointerEvent): Point => {
		const [x, y] = image ? pagePoint(image, e) : [0, 0];
		return { x, y };
	};

	/** The pointer on the page: pointing, choosing, and marking a region. Moving the page is the view's own. */
	function takePointer(view: ImageView): () => void {
		const target = view.pointerTarget;
		const gone = new AbortController();
		const { signal } = gone;
		/** Where a press began, on screen and on the page; `drag`: it marks a region. */
		let press: { x: number; y: number; at: Point; drag: boolean } | null = null;
		/** Escape has let go of the press. The button is still down, and its end is no click on what lies there. */
		let isLetGo = false;

		const far = (e: MouseEvent): boolean =>
			press !== null && Math.hypot(e.clientX - press.x, e.clientY - press.y) >= SMALLEST_DRAG;

		target.addEventListener(
			'pointerdown',
			(e) => {
				if (e.button !== 0 || !e.isPrimary) return;
				const drag = tool === 'region';
				isLetGo = false;
				press = { x: e.clientX, y: e.clientY, at: pointAt(e), drag };
				if (drag) target.setPointerCapture(e.pointerId);
			},
			{ signal },
		);
		target.addEventListener(
			'pointermove',
			(e) => {
				if (press?.drag) {
					const drawn = far(e) && room && frameBetween(press.at, pointAt(e), room);
					if (drawn) marking = onPixels(drawn);
					return;
				}
				if (e.buttons !== 0) return;
				const hit = hitAt(view, e);
				focus.point(hit && isBetweenLines(hit) ? null : hit);
				target.style.cursor = tool === 'region' ? 'crosshair' : hit ? 'pointer' : 'grab';
			},
			{ signal },
		);
		target.addEventListener(
			'pointerup',
			() => {
				if (marking) onregion?.(marking);
				marking = null;
			},
			{ signal },
		);
		target.addEventListener(
			'pointercancel',
			() => {
				marking = null;
				press = null;
			},
			{ signal },
		);
		target.addEventListener('pointerleave', () => focus.point(null), { signal });
		target.addEventListener(
			'click',
			(e) => {
				const moved = far(e) || isLetGo;
				isLetGo = false;
				press = null;
				if (moved || view.hasCaught) return;
				const hit = hitAt(view, e);
				if (!picking) focus.choose(hit);
				else if (hit) picking.onpick(hit.group);
			},
			{ signal },
		);
		target.addEventListener(
			'dblclick',
			(e) => {
				const hit = hitAt(view, e);
				const area = hit && areaOf(hit);
				if (area) show(area);
				else view.resetView();
			},
			{ signal },
		);
		// A region half drawn is let go of, and the press with it.
		window.addEventListener(
			'keydown',
			(e) => {
				if (e.key !== 'Escape' || !press?.drag) return;
				marking = null;
				press = null;
				isLetGo = true;
				e.preventDefault();
			},
			{ signal },
		);
		return () => gone.abort();
	}

	/**
	 * The pointer passes from one line of a region to the next. The region is not lit then: it would light up and go out
	 * again all the way down the page.
	 */
	const isBetweenLines = ({ group, line }: PageTarget): boolean =>
		!picking && line === null && !!page.groups.find(({ id }) => id === group)?.lineIds.length;
	const areaOf = (hit: PageTarget): Rect | null =>
		hit.line === null ? groupArea(marks, hit.group) : lineArea(marks, placed, hit.line);

	function onready({ picture: stage, image: view, meter }: ImageStageContext): () => void {
		const own = new PageMarks(stage, meter);
		const release = takePointer(view);
		layer = own;
		image = view;
		// The first fit was made before this: `onviewport` had no view to read it from.
		({ zoom, panX, panY } = view);
		return () => {
			release();
			own.close();
			layer = null;
			image = null;
		};
	}

	/** Show `rect` whole and as large as it goes. */
	export function show(rect: Rect): void {
		image?.flyTo(settled(viewOf(rect, image.stage), image.stage));
	}

	/** Bring a word, a cell, a line or a block into view where it is not, large enough to read; or a place on the page. */
	export function follow(to: PageTarget | Rect): void {
		const target = 'group' in to ? to : null;
		const area = target ? areaOf(target) : (to as Rect);
		if (!image || !area) return;
		const word = target?.word ? wordArea(marks, target.word) : null;
		const part = word ?? placed.cellArea(target?.cell ?? null) ?? area;
		const text = target?.line === null ? null : textSize(marks);
		const next = followTo(part, image.stage, image.goal, area, text ?? undefined);
		if (next) image.flyTo(next);
	}

	/** Show a line or a block whole. */
	export function showOnly(target: PageTarget): void {
		const area = areaOf(target);
		if (area) show(area);
	}

	/** Give the page the keyboard. */
	export const takeKeys = (): void =>
		image?.pointerTarget.closest<HTMLElement>('[tabindex]')?.focus();

	/** What lies over the picture goes away with the keyboard on it: the page has it then. */
	const keepKeys: Attachment<HTMLElement> = (element) => {
		const gone = new AbortController();
		const { signal } = gone;
		let isIn = false;
		element.addEventListener('focusin', () => (isIn = true), { signal });
		element.addEventListener('focusout', (e) => (isIn &&= e.relatedTarget === null), { signal });
		return () => {
			gone.abort();
			if (isIn && document.activeElement === document.body) takeKeys();
		};
	};

	let grip = $state<HTMLElement>();

	/** A box that is to be moved or resized is shown with so much of its size on each side of it. */
	const AROUND = 0.3;

	/** Choose a box and show it with what lies round it, and the keyboard on what moves it. */
	export async function hold(target: PageTarget): Promise<void> {
		focus.choose(target);
		const { x, y, w, h } = areaOf(target) ?? { x: 0, y: 0, w: 0, h: 0 };
		const [across, down] = [AROUND * w, AROUND * h];
		if (w > 0) show({ x: x - across, y: y - down, w: w + 2 * across, h: h + 2 * down });
		await tick();
		grip?.focus();
	}

	/** The same event anew. The wheel's stays in pixels: Firefox makes lines of them when `deltaMode` is asked for. */
	function again(e: Event): Event {
		if (!(e instanceof WheelEvent)) return new MouseEvent(e.type, e);
		const { type, deltaX, deltaY, clientX, clientY, ctrlKey } = e;
		return new WheelEvent(type, { deltaX, deltaY, clientX, clientY, ctrlKey, cancelable: true });
	}

	/** What lies over the picture lets the wheel through to it, and a click that pulled at nothing. */
	const passOn = (e: Event): void => {
		e.preventDefault();
		image?.pointerTarget.dispatchEvent(again(e));
	};

	/** Of the stage. */
	let size = $state({ width: 0, height: 0 });
	/** Some of the chosen box is to be seen. */
	const inView = $derived.by(() => {
		if (!box) return false;
		const [left, top] = [box.x * zoom + panX, box.y * zoom + panY];
		const [right, bottom] = [left + box.w * zoom, top + box.h * zoom];
		return right > 0 && bottom > 0 && left < size.width && top < size.height;
	});
	/** The bar stands over the box's top left corner, and stays on the stage where that is out of view. */
	const OVER_BOX =
		'translate(clamp(0.5rem, var(--px) + var(--x) * var(--z), 100cqw - 100% - 0.5rem), ' +
		'clamp(0.5rem, var(--py) + var(--y) * var(--z) - 100% - 0.375rem, 100cqh - 100% - 0.5rem))';
	/** On the screen, in CSS pixels: the side of a box that has no room for its edges' grips, and for any. */
	const [CRAMPED, TINY] = [56, 12];
	const side = $derived(box ? Math.min(box.w, box.h) * zoom : 0);

	/** The part of the page that is in view, as shares of it; null while all of it is. */
	export function seen(): Rect | null {
		void size.width;
		void size.height;
		// Where the page is going: what is pulled at on its small picture stays in the hand, and the page comes after.
		void [zoom, panX, panY];
		return image && !covered ? seenOf(image.goal, image.stage) : null;
	}

	/** Bring a place of the page, in shares of it, into the middle: after the hand that holds it, or flown to. */
	export function turnTo(at: Point, isHeld: boolean): void {
		if (!image) return;
		const to = lookAt(at, image.goal, image.stage);
		if (isHeld) image.steer(to);
		else image.flyTo(to);
	}

	/** Where the pointer is on the picture, in CSS pixels; null while it is a finger, or not there but on a button. */
	let hovered = $state.raw<Point | null>(null);
	function noticePointer({ target, pointerType, clientX, clientY }: PointerEvent): void {
		const isOnButton =
			target instanceof Element && target.closest('button, a, input, [role=slider], [data-corner]');
		hovered = pointerType === 'touch' || isOnButton ? null : { x: clientX, y: clientY };
	}
	/** The same on the picture. It may have lain still there since before there was one. */
	const pointer = $derived.by((): Point | null => {
		if (!image || !hovered || covered || size.width === 0) return null;
		const { left, top, right, bottom } = image.pointerTarget.getBoundingClientRect();
		const { x, y } = hovered;
		const isOn = x >= left && x < right && y >= top && y < bottom;
		return isOn ? { x: x - left, y: y - top } : null;
	});

	/** It steps aside while a frame is drawn, which it would cover. */
	const hasLens = $derived(lens && pointer !== null && !marking);

	export const zoomIn = (): void => image?.zoomIn();
	export const zoomOut = (): void => image?.zoomOut();
	export const fit = (): void => image?.resetView();
	export const actualSize = (): void => image?.actualSize();

	/** Without a GPU device the page is drawn in 2D: the line models read it without one too. */
	let flat = $state<boolean | null>(null);
	acquireGpu().then((gpu) => (flat = 'reason' in gpu));

	/** The device was lost, and no other came: the page is put on a stage that needs none. */
	function drawFlat(): void {
		shownUrl = '';
		flat = true;
	}
</script>

<div
	class={['@container/stage relative h-full min-h-0 w-full', hasLens && '**:cursor-none!']}
	bind:clientWidth={size.width}
	bind:clientHeight={size.height}
	role="presentation"
	onpointermove={noticePointer}
	onpointerleave={() => (hovered = null)}
	data-testid="page-stage"
>
	{#if url !== '' && flat !== null}
		{#key flat}
			<!-- Seen through while another picture is opened, and not hidden: the keyboard may be on it. -->
			<div
				class={[
					'h-full',
					covered
						? 'opacity-0'
						: !waiting &&
							'transition-opacity duration-(--duration-slow) motion-reduce:transition-none',
				]}
			>
				<ImageStage
					{url}
					label={page.name}
					{wording}
					keyboard
					fitPadding={16}
					{flat}
					{beforeZoom}
					{besideZoom}
					canPan={() => tool === 'hand'}
					{onready}
					onshown={(next) => {
						shownUrl = next;
						failed = null;
						onshown?.(next);
					}}
					onerror={({ kind, message }) => {
						if (kind === 'gpu') drawFlat();
						else failed = message;
					}}
					onviewport={() => {
						const view = untrack(() => image);
						if (view) ({ zoom, panX, panY } = view);
					}}
				>
					<div
						class="pointer-events-none absolute inset-0 z-10 overflow-hidden [container-type:size]"
						style:--z={zoom}
						style:--px="{panX}px"
						style:--py="{panY}px"
						aria-hidden="true"
						onwheel={passOn}
						data-testid="block-chips"
					>
						{#each chips.filter(({ key }) => !held || key !== focus.chosenGroup) as chip (chip.key)}
							{const pointedAt = $derived(
								focus.chosenGroup === chip.key || focus.hoveredGroup === chip.key,
							)}
							{const transform = $derived(chipAt(chip, pointedAt))}
							<ChipButton
								label={pointedAt ? chip.name : chip.text}
								aria-label={chip.name}
								focusable={false}
								selected={picking
									? picking.picked.includes(chip.key)
									: focus.chosenGroup === chip.key}
								class={[
									'absolute top-0 left-0 max-w-40',
									pointedAt && 'z-1',
									tool === 'hand' && 'pointer-events-auto',
									only && !only.groups.has(chip.key) && 'opacity-40',
								]}
								style="height: {CHIP_HEIGHT_PX}px; font-size: {CHIP_FONT_PX}px; transform: {transform}"
								data-block={chip.key}
								onpointerenter={() => focus.point({ group: chip.key, line: null })}
								onpointerleave={() => focus.point(null)}
								onclick={() =>
									picking
										? picking.onpick(chip.key)
										: focus.choose({ group: chip.key, line: null })}
								ondblclick={() => !picking && showOnly({ group: chip.key, line: null })}
							/>
						{/each}
					</div>
					{#if boxes && held && box && room}
						{const target = $derived({ group: held.group, line: held.line })}
						{const name = $derived(boxes.nameOf(target))}
						<div
							class="pointer-events-none absolute inset-0 z-10 overflow-hidden [--frame:#3b82f6] [container-type:size]"
							style:--z={zoom}
							style:--px="{panX}px"
							style:--py="{panY}px"
							onwheel={passOn}
						>
							{#if side >= TINY}
								<div
									class="absolute top-0 left-0"
									role="group"
									aria-label={name}
									style:width="calc({room.width}px * var(--z))"
									style:height="calc({room.height}px * var(--z))"
									style:transform="translate(var(--px), var(--py))"
									{@attach keepKeys}
								>
									<Frame
										frame={box}
										{room}
										words={boxes.words}
										{pointAt}
										small={side < CRAMPED}
										class={[
											'has-focus-visible:outline-2 -outline-offset-1 outline-(--frame)',
											pulled && 'outline-2',
										]}
										onpull={pullTo}
										onlet={letGo}
										onclick={passOn}
										data-testid="box-frame"
									/>
								</div>
							{/if}
							{#if hasBar && inView}
								<!-- What a tooltip says of it stands over it (`data-tip-side`): under it is the box. -->
								<div
									class="border-border bg-card/95 text-card-foreground pointer-events-auto absolute top-0 left-0 flex items-center gap-0.5 rounded-md border p-0.5 shadow-sm backdrop-blur"
									style:--x="{box.x}px"
									style:--y="{box.y}px"
									style:transform={OVER_BOX}
									role="toolbar"
									aria-label={name}
									data-tip-side="top"
									data-testid="box-bar"
									{@attach keepKeys}
								>
									<button
										type="button"
										class="hover:bg-control focus-visible:ring-ring flex h-6 min-w-0 cursor-move touch-none items-center gap-0.5 rounded-sm pr-1.5 text-xs outline-none focus-visible:ring-2"
										aria-label="{boxes.words.move}: {name}"
										{...{ 'aria-description': boxes.words.how }}
										bind:this={grip}
										onpointerdown={pullWhole}
										ondblclick={() => showOnly(target)}
										onkeydown={stepWhole}
										onkeyup={({ key }) => key in WAYS && letGo()}
										onblur={() => letGo()}
										data-action="move"
									>
										<GripVertical class="text-muted-foreground size-3.5 shrink-0" />
										<span class="max-w-40 truncate">{name}</span>
									</button>
									{@render boxes.actions(target)}
								</div>
							{/if}
						</div>
					{/if}
					{#if hasLens && image && pointer}
						<Lens {image} view={{ zoom, panX, panY }} at={pointer} {adjust} />
					{/if}
				</ImageStage>
			</div>
		{/key}
	{/if}

	{#if error || failed}
		<div
			class="bg-background absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 p-6 text-center"
			role="alert"
		>
			<p class="text-muted-foreground max-w-md text-sm">
				{wording.failed}
				<!-- The caller says it in words; what the picture's own loading says is for a technician. -->
				<span class={['mt-1 block text-xs break-words', !error && 'font-mono']}
					>{error ?? failed}</span
				>
			</p>
			{#if onretry}
				<Button variant="secondary" size="sm" onclick={onretry}>{wording.tryAgain}</Button>
			{/if}
		</div>
	{:else if covered}
		<div class="absolute inset-0 z-10 flex items-center justify-center">
			{@render waiting?.()}
			<!-- Where there is something to look at, only a wait that is felt is told of. -->
			<span
				class={[
					'relative',
					waiting &&
						'bg-card/90 rounded-md p-1.5 transition-opacity delay-400 duration-(--duration-base) starting:opacity-0',
				]}><Spinner size="lg" label={picture === '' ? wording.fetching : wording.opening} /></span
			>
		</div>
	{:else if status}
		<div
			class="bg-card/90 text-card-foreground border-border pointer-events-none absolute top-2 left-2 z-10 flex items-center rounded-md border px-2 py-1 text-xs shadow-sm backdrop-blur"
		>
			<Spinner size="sm" label={status} showLabel />
			<!-- Not read aloud: it changes every other second. -->
			{#if share !== undefined}
				<span class="text-muted-foreground ml-1.5 tabular-nums" aria-hidden="true"
					>{Math.round(100 * share)} %</span
				>
			{/if}
		</div>
	{/if}

	{@render children?.()}
</div>
