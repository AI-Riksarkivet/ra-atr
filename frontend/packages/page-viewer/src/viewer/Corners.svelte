<script lang="ts">
	// What is kept of a scan, with corners that are moved each by itself: for a leaf that lies askew. The small squares
	// between two corners make another corner where they are pulled to.
	import type { Point, Size } from '@ra-atr/document';
	import { follow } from './follow.ts';
	import { SHARES, within } from './frame.ts';

	let {
		corners,
		size,
		says,
		between,
		pointAt,
		onpull,
	}: {
		/** In shares of the scan's width and height. */
		corners: readonly Point[];
		/** The scan's, as it is seen. */
		size: Size;
		/** What a corner is called, counted from 1, and where it is in percent. */
		says: (n: number, x: number, y: number) => string;
		/** What the square between two corners is for. */
		between: string;
		pointAt: (e: PointerEvent) => Point;
		onpull: (corners: Point[]) => void;
	} = $props();

	/** So many steps with Shift. */
	const LEAP = 10;
	const KEYS: Record<string, readonly [x: number, y: number]> = {
		ArrowLeft: [-1, 0],
		ArrowRight: [1, 0],
		ArrowUp: [0, -1],
		ArrowDown: [0, 1],
	};

	const middles = $derived(
		corners.map((a, i) => {
			const b = corners[(i + 1) % corners.length]!;
			return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
		}),
	);
	const drawn = $derived(
		corners.map(({ x, y }) => `${x * size.width},${y * size.height}`).join(' L '),
	);
	const percent = (share: number): number => Math.round(share * 1000) / 10;

	const put = (all: readonly Point[], i: number, { x, y }: Point): Point[] =>
		all.map((corner, n) => (n === i ? { x: within(x, 0, 1), y: within(y, 0, 1) } : corner));

	/** Corner `i` of these follows the pointer; where that was not meant, it is as before. */
	function pull(
		e: PointerEvent & { currentTarget: HTMLElement },
		all: readonly Point[],
		i: number,
	): void {
		if (e.button !== 0 || !e.isPrimary) return;
		const [before, start, from] = [[...corners], pointAt(e), all[i]!];
		follow(e, e.currentTarget, {
			onmove: (e) => {
				const { x, y } = pointAt(e);
				onpull(put(all, i, { x: from.x + x - start.x, y: from.y + y - start.y }));
			},
			onend: (isMeant) => {
				if (!isMeant) onpull(before);
			},
		});
	}

	function onkeydown(e: KeyboardEvent, i: number): void {
		const way = KEYS[e.key];
		if (way) {
			const by = SHARES.step * (e.shiftKey ? LEAP : 1);
			const { x, y } = corners[i]!;
			onpull(put(corners, i, { x: x + way[0] * by, y: y + way[1] * by }));
		} else if ((e.key === 'Delete' || e.key === 'Backspace') && corners.length > 3)
			onpull(corners.filter((_, n) => n !== i));
		else return;
		e.preventDefault();
	}
</script>

<svg class="absolute inset-0 size-full overflow-visible" aria-hidden="true">
	<!-- What is left out lies in the shade. -->
	<path
		d="M 0,0 H {size.width} V {size.height} H 0 Z M {drawn} Z"
		fill-rule="evenodd"
		class="fill-background/70"
	/>
	<path d="M {drawn} Z" class="stroke-background fill-none stroke-4" />
	<path d="M {drawn} Z" class="stroke-primary fill-none stroke-2" />
</svg>
{#each middles as at, i (i)}
	<!-- For the pointer alone: with the keyboard the corners that are there are moved. -->
	<span
		class="group pointer-events-auto absolute size-6 -translate-1/2 cursor-copy touch-none"
		style:left="{100 * at.x}%"
		style:top="{100 * at.y}%"
		role="presentation"
		title={between}
		data-between={i}
		onpointerdown={(e) => pull(e, corners.toSpliced(i + 1, 0, at), i + 1)}
	>
		<span
			class="border-primary bg-background group-hover:bg-primary absolute top-1/2 left-1/2 size-2.5 -translate-1/2 border"
		></span>
	</span>
{/each}
{#each corners as at, i (i)}
	<button
		type="button"
		class="focus-visible:ring-ring pointer-events-auto absolute size-7 -translate-1/2 cursor-move touch-none rounded-xs outline-none focus-visible:ring-2"
		style:left="{100 * at.x}%"
		style:top="{100 * at.y}%"
		aria-label={says(i + 1, percent(at.x), percent(at.y))}
		data-corner={i}
		onpointerdown={(e) => pull(e, corners, i)}
		onkeydown={(e) => onkeydown(e, i)}
	>
		<span
			class="border-background bg-primary absolute top-1/2 left-1/2 size-3 -translate-1/2 rounded-xs border-2"
		></span>
	</button>
{/each}
