<script lang="ts">
	// The app's lion with its letter, folded of paper. It is drawn in the page and not shown as a picture, so that its
	// parts can move (`start.css`): its eyes follow the pointer, as somebody's do who is waiting to be told what to read.
	import type { ClassValue } from 'svelte/elements';
	import LionDrawing from './LionDrawing.svelte';

	let { class: className }: { class?: ClassValue } = $props();

	/** So far its eyes go within the glasses, and so far away is what it looks at with all of that. */
	const FARTHEST = 13;
	const AWAY = 120;

	let lion: HTMLElement;
	let look = $state({ x: 0, y: 0 });

	/** What it does of itself, now and then. Between them nothing runs, so that it costs nothing. */
	const DOES = ['blinks', 'blinks', 'sways'] as const;
	let does = $state<(typeof DOES)[number] | 'rests'>('rests');
	$effect(() => {
		let next = 0;
		const every = setInterval(() => (does = DOES[next++ % DOES.length]!), 4500);
		return () => clearInterval(every);
	});

	function follow({ clientX, clientY, pointerType }: PointerEvent): void {
		if (pointerType === 'touch' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
		const { x, y, width, height } = lion.getBoundingClientRect();
		if (width === 0) return;
		// Its eyes are a little to the right of the middle, in the upper third.
		const [across, down] = [clientX - x - width * 0.56, clientY - y - height * 0.3];
		const away = Math.hypot(across, down) || 1;
		const far = (FARTHEST * Math.min(1, away / AWAY)) / away;
		look = { x: Math.round(across * far), y: Math.round(down * far) };
	}
</script>

<svelte:window onpointermove={follow} />
<svelte:document onpointerleave={() => (look = { x: 0, y: 0 })} />

<div
	bind:this={lion}
	class={className}
	style:--look-x={look.x}
	style:--look-y={look.y}
	aria-hidden="true"
	data-lion={does}
	onanimationend={() => (does = 'rests')}
>
	<LionDrawing class="size-full overflow-visible" />
</div>
