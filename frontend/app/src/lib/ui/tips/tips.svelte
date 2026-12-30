<script lang="ts">
	// The tooltip of the whole app, put on the page once, in its `Tooltip.Provider`. Whatever cannot be read on a control
	// (what an icon does, which key does the same) comes up beside it when a pointer rests on it, when the keyboard gets to
	// it, and when a finger stays on it; and so does a text that is cut off. The words are the ones that a screen reader is
	// given (`aria-label`, `aria-description`, `aria-keyshortcuts`): there is one text to write for each control, and none
	// can be without its tip. `data-tip-side` on an element, or round it, says on which side of it the tip stands.
	import { on } from 'svelte/events';
	import { Kbd } from '@ui-kit/core/kbd';
	import * as Tooltip from '@ui-kit/core/tooltip';
	import { SAY, tipAt, tipOn, type Tipped } from './tips.ts';

	/** How long a pointer or the keyboard stays on something before its tip comes, in milliseconds. */
	const REST = 450;
	/** After a tip the next one comes at once, for this long. */
	const WARM = 400;
	/** The way from an element to its tip, and back. */
	const LEAVE = 120;
	/** These do something, and what has the focus after them got it from that: nobody asked what it is. */
	const DOES = ['Enter', ' ', 'Escape'];
	/** A finger that stays for this long asks what it is on; a tip that it brought up stays for a while after it. */
	const HOLD = 500;
	const READ = 2500;

	type Means = 'pointer' | 'keyboard' | 'finger';

	let shown = $state.raw<Tipped | null>(null);
	let open = $state(false);
	let means = $state<Means>('pointer');
	/** What the pointer or the keyboard is on. Its tip does not come back when it was sent away. */
	let at: Element | null = null;
	/** Which of the two got there. */
	let by: Means = 'pointer';
	let closedAt = -Infinity;
	/** When Escape last sent one away. */
	let sentAwayAt = -Infinity;
	let timer: ReturnType<typeof setTimeout> | undefined;
	/** The finger has brought up a tip: letting go is no press. */
	let held = false;
	/** Where the pointer was let go of last. What a press has brought up under it there was not asked about. */
	let pressedAt = { x: NaN, y: NaN };
	/** '' once the pointer was pressed after it: a field that is pressed takes the focus as if a key had brought it. */
	let lastKey = '';

	type Side = 'top' | 'right' | 'bottom' | 'left';
	const side = $derived.by((): Side => {
		if (means === 'finger') return 'top';
		const asked = shown?.element.closest<HTMLElement>('[data-tip-side]')?.dataset.tipSide;
		return (asked as Side | undefined) ?? 'bottom';
	});

	function show(tip: Tipped, by: Means): void {
		shown = tip;
		means = by;
		open = true;
	}

	function hide(): void {
		clearTimeout(timer);
		if (open) closedAt = performance.now();
		open = false;
	}

	function go(to: Tipped | null, who: Means): void {
		if ((to?.element ?? null) === at) return;
		// What the keyboard is on keeps its tip while the pointer moves over what has none.
		if (!to && open && means === 'keyboard' && who === 'pointer') return;
		at = to?.element ?? null;
		by = who;
		// What lies under a tip that was sent away is not asked about.
		if (who === 'pointer' && performance.now() - sentAwayAt < WARM) return;
		clearTimeout(timer);
		if (!to) timer = setTimeout(hide, LEAVE);
		else if (open || performance.now() - closedAt < WARM) show(to, who);
		else timer = setTimeout(show, REST, to, who);
	}

	function onpointerover({ target, pointerType, clientX: x, clientY: y }: PointerEvent): void {
		if (pointerType === 'touch' || (x === pressedAt.x && y === pressedAt.y)) return;
		if ((target as Element).closest('[data-slot=tooltip-content]')) {
			// It stays while it is read.
			clearTimeout(timer);
			at = shown?.element ?? null;
		} else go(tipAt(target as Element), 'pointer');
	}

	function onpointerdown({ target, pointerType }: PointerEvent): void {
		hide();
		lastKey = '';
		held = false;
		const tip = pointerType === 'touch' && tipAt(target as Element);
		if (!tip) return;
		timer = setTimeout(() => {
			held = true;
			show(tip, 'finger');
		}, HOLD);
	}

	function letGo({ pointerType, clientX: x, clientY: y }: PointerEvent): void {
		pressedAt = { x, y };
		if (pointerType !== 'touch') return;
		clearTimeout(timer);
		if (open) timer = setTimeout(hide, READ);
	}

	function onclick(e: MouseEvent): void {
		if (!held) return hide();
		held = false;
		e.preventDefault();
		e.stopPropagation();
	}

	$effect(() =>
		on(document, SAY, ({ target }) => {
			const tip = tipOn(target as Element);
			if (!tip) return;
			clearTimeout(timer);
			at = tip.element;
			by = 'keyboard';
			show(tip, by);
		}),
	);

	const element = $derived(shown?.element);
	// What it says can change: by being pointed at, when something was copied, or when a menu was opened.
	$effect(() => {
		if (!open || !element) return;
		const read = (): void => {
			const now = tipOn(element);
			if (now?.element === element) shown = now;
			else hide();
		};
		read();
		const observer = new MutationObserver(read);
		observer.observe(element, {
			subtree: true,
			childList: true,
			characterData: true,
			attributeFilter: ['aria-label', 'aria-description', 'aria-keyshortcuts', 'aria-expanded'],
		});
		return () => observer.disconnect();
	});
</script>

<svelte:document
	{onpointerover}
	onpointerout={({ relatedTarget }) => {
		// Out of the window.
		if (!relatedTarget) go(null, 'pointer');
	}}
	onpointerdowncapture={onpointerdown}
	onpointerupcapture={letGo}
	onpointercancelcapture={letGo}
	onclickcapture={onclick}
	onkeydowncapture={({ key }) => (lastKey = key)}
	oninputcapture={hide}
	onfocusin={({ target }) => {
		const isByKey = lastKey !== '' && !DOES.includes(lastKey);
		if (isByKey && (target as Element).matches(':focus-visible'))
			go(tipOn(target as Element), 'keyboard');
	}}
	onfocusout={() => {
		// A menu takes the focus along with the pointer, which stays where it is.
		if (by === 'keyboard') go(null, 'keyboard');
	}}
	onscrollcapture={({ target }) => {
		if (means !== 'keyboard' && shown && (target as Node).contains(shown.element)) hide();
	}}
/>

<Tooltip.Root
	bind:open={
		() => open,
		(next) => {
			// It is opened here alone, and sent away from there: with Escape.
			if (next) return;
			hide();
			sentAwayAt = performance.now();
		}
	}
>
	<!-- In front of the windows and menus, which are at 50: one that comes later than this would lie over it. In the
	     theme's own colours, as those are: the shared one is dark on light, and its keys are drawn for that. -->
	<Tooltip.Content
		role="tooltip"
		class="bg-popover text-popover-foreground border-border shadow-float z-60 border"
		arrowClasses="hidden"
		customAnchor={element}
		{side}
		sideOffset={6}
	>
		{shown?.text}
		{#each shown?.keys ?? [] as key (key)}<Kbd
				class="in-data-[slot=tooltip-content]:bg-muted in-data-[slot=tooltip-content]:text-muted-foreground"
				>{key}</Kbd
			>{/each}
	</Tooltip.Content>
</Tooltip.Root>
