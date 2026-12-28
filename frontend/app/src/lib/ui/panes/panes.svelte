<script lang="ts" module>
	import type { Snippet } from 'svelte';

	/** A pane at the side of the main one, to be made larger or smaller, or shut. */
	export interface SidePane {
		content: Snippet;
		/** The size it has to begin with, where all the panes together have this much room; in CSS pixels. */
		usual: (room: { width: number; height: number }) => number;
		/** The least it can have. */
		least: number;
		/** What its divider is called: "Width of the text". */
		label: string;
		/** What brings it back when it is shut: "Show the text". */
		show: string;
	}

	type Side = 'before' | 'after';

	/** What its divider says, in the language of the app. */
	export interface PanesWording {
		size: (pixels: number) => string;
		shut: string;
	}
</script>

<script lang="ts">
	// Panes beside each other, or stacked: the main one, and one at each side that a person pulls to the size they want,
	// or shut. What they chose is remembered. The divider with its grip, a pane that snaps shut and the tab that brings it
	// back are adapted from Baby UI's `resizable` (https://github.com/kanakkholwal/baby-ui, Apache-2.0; see
	// THIRD_PARTY.md), which shares the room out in percent.
	import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from '@lucide/svelte';
	import { cn } from '@ui-kit/core/utils';
	import { keep, recallJson } from '#lib/kept.ts';
	import { DIVIDER, fitted, pulledTo, type Pane } from './panes.ts';

	let {
		name,
		stacked = false,
		least,
		before,
		after,
		wording,
		children,
	}: {
		/** What the sizes are remembered under. */
		name: string;
		/** One below the other: every size is a height, and else a width. */
		stacked?: boolean;
		/** The least size of the main one, in CSS pixels. */
		least: number;
		before: SidePane | null;
		after: SidePane | null;
		wording: PanesWording;
		/** The main one. It is told which of the others can be seen. */
		children: Snippet<[Readonly<Record<Side, boolean>>]>;
	} = $props();

	type Chosen = Partial<Record<Side, Pick<Pane, 'size' | 'shut'>>>;

	const id = $props.id();
	/** How far an arrow key moves a divider, and with Shift. */
	const [STEP, LEAP] = [16, 64];

	let across = $state(0);
	let down = $state(0);
	const room = $derived(stacked ? down : across);
	let chosen = $derived(remembered(name));
	let pulled = $state<Side | null>(null);

	const paneOf = (side: Side): Pane | null => {
		const pane = side === 'before' ? before : after;
		if (!pane) return null;
		const usual = { size: pane.usual({ width: across, height: down }), shut: false };
		return { ...usual, ...chosen[side], least: pane.least };
	};
	const sides = $derived([paneOf('before'), paneOf('after')] as const);
	const sizes = $derived(fitted(room, least, sides));
	const at = (side: Side): 0 | 1 => (side === 'before' ? 0 : 1);
	const sizeOf = (side: Side): number => sizes[at(side)];
	/** The most that the pane can have while the other one stays as it is. */
	const mostOf = (side: Side): number =>
		room -
		least -
		DIVIDER * sides.filter(Boolean).length -
		sizeOf(side === 'before' ? 'after' : 'before');

	function put(side: Side, { size, shut }: Pick<Pane, 'size' | 'shut'>): void {
		chosen = { ...chosen, [side]: { size, shut } };
	}
	function done(): void {
		pulled = null;
		keep(name, JSON.stringify(chosen));
	}
	function remembered(name: string): Chosen {
		const kept: Chosen = Object(recallJson(name));
		const known = (of?: Pick<Pane, 'size' | 'shut'>) => of && Number.isFinite(of.size);
		return Object.fromEntries(Object.entries(kept).filter(([, of]) => known(of)));
	}

	/** Shut it, or open it again. */
	function swing(side: Side): void {
		const pane = paneOf(side);
		if (!pane) return;
		put(side, { ...pane, shut: !pane.shut });
		done();
	}

	function pull(e: PointerEvent & { currentTarget: HTMLElement }, side: Side): void {
		const pane = paneOf(side);
		if (!pane || pulled || e.button !== 0 || !e.isPrimary) return;
		const { currentTarget: divider } = e;
		const placeOf = (e: PointerEvent) => (stacked ? e.clientY : e.clientX);
		const start = placeOf(e);
		const [former, size, most] = [chosen, sizeOf(side), mostOf(side)];
		const ended = new AbortController();
		const { signal } = ended;
		divider.setPointerCapture(e.pointerId);
		const end = () => {
			ended.abort();
			done();
		};
		const back = () => {
			chosen = former;
			end();
		};
		const move = (e: PointerEvent) => {
			const by = side === 'before' ? placeOf(e) - start : start - placeOf(e);
			if (!pulled && Math.abs(by) < 3) return;
			pulled = side;
			// Shut again, it opens to what it had before.
			put(side, pulledTo({ ...pane, size: pane.shut ? pane.size : size }, size + by, most));
		};
		divider.addEventListener('pointermove', move, { signal });
		divider.addEventListener('pointercancel', back, { signal });
		divider.addEventListener(
			'pointerup',
			() => {
				// A press on one that is shut opens it.
				if (!pulled && pane.shut) put(side, { ...pane, shut: false });
				end();
			},
			{ signal },
		);
		window.addEventListener(
			'keydown',
			(e) => {
				if (e.key !== 'Escape') return;
				e.preventDefault();
				e.stopPropagation();
				back();
			},
			{ signal, capture: true },
		);
	}

	function onkeydown(e: KeyboardEvent, side: Side): void {
		const pane = paneOf(side);
		if (!pane || pulled) return;
		const [size, most] = [sizeOf(side), mostOf(side)];
		const step = (e.shiftKey ? LEAP : STEP) * (side === 'before' ? 1 : -1);
		const to = {
			[stacked ? 'ArrowUp' : 'ArrowLeft']: size - step,
			[stacked ? 'ArrowDown' : 'ArrowRight']: size + step,
			Home: pane.least,
			End: most,
		};
		if (e.key !== 'Enter' && !(e.key in to)) return;
		// They are the divider's, not the page's.
		e.preventDefault();
		if (e.key === 'Enter') return swing(side);
		const wanted = to[e.key];
		if (pane.shut && wanted < 0) return;
		put(side, pulledTo(pane, Math.max(pane.least, wanted), most));
		done();
	}
</script>

{#snippet divider(side: Side, { label, show }: SidePane)}
	{const pane = $derived(sides[at(side)])}
	{const size = $derived(Math.round(sizeOf(side)))}
	{const Back = $derived(
		side === 'before' ? (stacked ? ChevronDown : ChevronRight) : stacked ? ChevronUp : ChevronLeft,
	)}
	<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
	<div
		role="separator"
		tabindex="0"
		class={cn(
			'group/divider relative z-10 shrink-0 touch-none outline-none before:absolute',
			stacked
				? 'cursor-row-resize before:inset-x-0 before:-inset-y-1 pointer-coarse:before:-inset-y-2.5'
				: 'cursor-col-resize before:inset-y-0 before:-inset-x-1 pointer-coarse:before:-inset-x-2.5',
			pane?.shut && 'cursor-pointer',
		)}
		style:flex-basis="{DIVIDER}px"
		aria-orientation={stacked ? 'horizontal' : 'vertical'}
		aria-label={pane?.shut ? show : label}
		aria-controls="{id}-{side}"
		aria-valuemin={0}
		aria-valuemax={Math.max(size, Math.round(mostOf(side)))}
		aria-valuenow={size}
		aria-valuetext={pane?.shut ? wording.shut : wording.size(size)}
		data-tip-side={stacked ? 'top' : side === 'before' ? 'right' : 'left'}
		data-divider={side}
		onpointerdown={(e) => pull(e, side)}
		ondblclick={() => {
			const { [side]: _, ...others } = chosen;
			chosen = others;
			done();
		}}
		onkeydown={(e) => onkeydown(e, side)}
	>
		{#if pane?.shut}
			<span
				class={cn(
					'border-border bg-card text-muted-foreground group-hover/divider:border-muted-foreground group-hover/divider:text-foreground group-focus-visible/divider:ring-ring absolute grid place-items-center rounded-sm border shadow-sm group-focus-visible/divider:ring-2',
					stacked
						? ['left-1/2 h-4 w-10 -translate-x-1/2', side === 'before' ? 'top-0' : 'bottom-0']
						: ['top-1/2 h-10 w-4 -translate-y-1/2', side === 'before' ? 'left-0' : 'right-0'],
				)}
				aria-hidden="true"><Back class="size-3.5" /></span
			>
		{:else}
			<span
				class={cn(
					'bg-field-line group-hover/divider:bg-foreground group-focus-visible/divider:bg-foreground group-focus-visible/divider:ring-ring absolute top-1/2 left-1/2 -translate-1/2 rounded-full transition-colors duration-(--duration-fast) group-focus-visible/divider:ring-2 group-focus-visible/divider:ring-offset-2',
					stacked ? 'h-1 w-8' : 'h-8 w-1',
					pulled === side && 'bg-foreground',
				)}
				aria-hidden="true"
			></span>
		{/if}
	</div>
{/snippet}

{#snippet pane(side: Side, { content }: SidePane)}
	<div
		id="{id}-{side}"
		class="[container-type:size] shrink-0 overflow-hidden"
		style:flex-basis="{sizeOf(side)}px"
		hidden={sides[at(side)]?.shut}
		data-pane={side}
	>
		{@render content()}
	</div>
{/snippet}

<div
	bind:clientWidth={across}
	bind:clientHeight={down}
	class={[
		'flex h-full min-h-0 w-full min-w-0',
		stacked && 'flex-col',
		pulled && ['select-none', stacked ? 'cursor-row-resize' : 'cursor-col-resize'],
	]}
	data-slot="panes"
	role="presentation"
	ondragstart={(e) => {
		// What comes to lie under the pointer, a picture or a link, is not what was pressed.
		if (pulled) e.preventDefault();
	}}
>
	{#if before}
		{@render pane('before', before)}
		{@render divider('before', before)}
	{/if}
	<div class="min-h-0 min-w-0 flex-1 overflow-hidden" data-pane="main">
		{@render children({
			before: sides[0] !== null && !sides[0].shut,
			after: sides[1] !== null && !sides[1].shut,
		})}
	</div>
	{#if after}
		{@render divider('after', after)}
		{@render pane('after', after)}
	{/if}
</div>
