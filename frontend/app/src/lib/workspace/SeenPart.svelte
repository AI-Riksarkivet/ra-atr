<script lang="ts">
	// On the small picture of the open page, while only a part of it is in view: which part that is. Pressed anywhere, or
	// pulled at, the page goes there. The keyboard moves the page itself, with its arrows.
	import type { Point, Rect } from '#lib/types.ts';

	let {
		seen,
		onlook,
	}: { /** In shares of the page. */ seen: Rect; onlook: (at: Point, isHeld: boolean) => void } =
		$props();

	/** From where in the frame it is held to its middle, in shares of the page; null while nobody holds it. */
	let held: Point | null = null;

	function placeOf(e: PointerEvent & { currentTarget: HTMLElement }): Point {
		const { left, top, width, height } = e.currentTarget.getBoundingClientRect();
		return { x: (e.clientX - left) / width, y: (e.clientY - top) / height };
	}

	function press(e: PointerEvent & { currentTarget: HTMLElement }): void {
		if (e.button !== 0 || !e.isPrimary) return;
		// The link that it lies in leads to the page that is open already, and would be dragged along.
		e.preventDefault();
		e.currentTarget.setPointerCapture(e.pointerId);
		const at = placeOf(e);
		const middle = { x: seen.x + seen.w / 2, y: seen.y + seen.h / 2 };
		const isIn = Math.abs(at.x - middle.x) <= seen.w / 2 && Math.abs(at.y - middle.y) <= seen.h / 2;
		held = isIn ? { x: middle.x - at.x, y: middle.y - at.y } : { x: 0, y: 0 };
		if (!isIn) onlook(at, false);
	}

	function pull(e: PointerEvent & { currentTarget: HTMLElement }): void {
		if (!held) return;
		const at = placeOf(e);
		onlook({ x: at.x + held.x, y: at.y + held.y }, true);
	}

	const letGo = (): void => void (held = null);
</script>

<span
	class="absolute inset-0 cursor-grab touch-none overflow-hidden active:cursor-grabbing"
	role="presentation"
	aria-hidden="true"
	onpointerdown={press}
	onpointermove={pull}
	onpointerup={letGo}
	onpointercancel={letGo}
	onclick={(e) => e.preventDefault()}
	ondragstart={(e) => e.preventDefault()}
	data-testid="minimap"
>
	<!-- What is not in view steps back. -->
	<span
		class="outline-primary absolute min-h-1.5 min-w-1.5 rounded-2xs shadow-[0_0_0_100rem_oklch(0_0_0/0.45)] outline-2"
		style:left="{100 * seen.x}%"
		style:top="{100 * seen.y}%"
		style:width="{100 * seen.w}%"
		style:height="{100 * seen.h}%"
		data-seen
	></span>
</span>
