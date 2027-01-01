/**
 * A menu comes out of its button, and goes back into it: it has the button's place and shape at first, swells to its own,
 * a little past it, and comes to rest. What stands in it comes last, and goes first.
 *
 * What opens without a button, by a right click for one, grows as `glass.css` says.
 */
import { drawsOnCard } from './draws-on-card.ts';
import { isLessMotion } from './less-motion.ts';

/** The menus and lists that hang from something. The library puts them into the body itself. */
const HANGS = '.unfolds,[data-slot=select-content]';

const OPENS = 420;
const CLOSES = 170;
/**
 * For so long nothing in it can be pressed: it begins under the pointer, and letting go of the button would choose what
 * happens to have grown there.
 */
const RIPENS = 160;
/** It is placed in the frame that it comes in, or soon after. */
const TRIES = 5;

/** The second press of a double click comes within this time, and hardly beside the first. */
const TWICE = { within: 500, beside: 4 };
const PRESSES = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'dblclick'] as const;

export interface Box {
	x: number;
	y: number;
	width: number;
	height: number;
}

/** What `box` has to go through to lie where `button` is, with corners that look as round as they are. */
export function asButton(button: Box, box: Box, radius: number) {
	const [wide, high] = [button.width / box.width, button.height / box.height];
	return {
		transform: `translate(${button.x - box.x}px, ${button.y - box.y}px) scale(${wide}, ${high})`,
		borderRadius: `${radius / wide}px / ${radius / high}px`,
	};
}

/** A menu beside another one grows from the edge of its row, and never lies over that: one is still reading there. */
const EDGE = 12;
export function beginning({ x, y, width, height }: Box, side: string | undefined): Box {
	if (side === 'left') return { x: x - EDGE, y, width: EDGE, height };
	if (side === 'right') return { x: x + width, y, width: EDGE, height };
	return { x, y, width, height };
}

const buttonOf = (menu: HTMLElement): HTMLElement | null =>
	menu.id ? document.querySelector(`[aria-controls="${CSS.escape(menu.id)}"]`) : null;

const inIt = (menu: HTMLElement): Element[] =>
	[...menu.children].filter((child) => !child.classList.contains('glide-light'));

function open(menu: HTMLElement, button: HTMLElement, tries = TRIES): void {
	const box = menu.getBoundingClientRect();
	if (box.bottom <= 0 && tries > 0) {
		requestAnimationFrame(() => open(menu, button, tries - 1));
		return;
	}
	if (menu.dataset.state !== 'open' || !box.width || !box.height) return;
	const style = getComputedStyle(menu);
	const at = beginning(button.getBoundingClientRect(), menu.dataset.side);
	const from = asButton(at, box, parseFloat(style.borderRadius) || 0);
	const easing = style.getPropertyValue('--ease-glide') || 'ease-out';
	menu.animate([{ transformOrigin: '0 0', ...from }, { transformOrigin: '0 0' }], {
		duration: OPENS,
		easing,
	});
	menu.animate({ opacity: [0, 1] }, { duration: 80 });
	// To blur them is work for the processor where there is no graphics card.
	const [blurred, sharp] = drawsOnCard() ? ['blur(6px)', 'blur(0)'] : ['none', 'none'];
	const hidden = { opacity: 0, filter: blurred };
	for (const child of inIt(menu))
		child.animate([hidden, { ...hidden, offset: 0.25 }, { opacity: 1, filter: sharp }], {
			duration: 280,
			easing: 'ease-out',
		});
	setTimeout(() => {
		if (menu.dataset.flows === 'opens') menu.dataset.flows = 'open';
	}, RIPENS);
}

function close(menu: HTMLElement, button: HTMLElement): void {
	const radius = parseFloat(getComputedStyle(menu).borderRadius) || 0;
	for (const moving of menu.getAnimations()) moving.cancel();
	const box = menu.getBoundingClientRect();
	const to = beginning(button.getBoundingClientRect(), menu.dataset.side);
	if (!box.width || !box.height || !to.height) return;
	const timing = {
		duration: CLOSES,
		easing: 'cubic-bezier(0.4, 0, 0.6, 1)',
		fill: 'forwards',
	} as const;
	menu.animate(
		[{ transformOrigin: '0 0' }, { transformOrigin: '0 0', ...asButton(to, box, radius) }],
		timing,
	);
	menu.animate([{ opacity: 1 }, { opacity: 1, offset: 0.55 }, { opacity: 0 }], timing);
	for (const child of inIt(menu))
		child.animate({ opacity: [1, 0] }, { duration: CLOSES / 2, fill: 'forwards' });
}

function begin(menu: HTMLElement): void {
	const button = buttonOf(menu);
	if (!button) return;
	menu.dataset.flows = 'opens';
	requestAnimationFrame(() => open(menu, button));
}

/**
 * Whoever chooses in a menu with a double click presses a second time where the menu was. That would reach what lay
 * behind it, and end what the first press has begun, as the writing of a line.
 */
class SecondPress {
	#last: PointerEvent | null = null;
	#until = 0;

	/** `menu` has closed. It was by a press in it, or by something else. */
	closed(menu: HTMLElement): void {
		const { target } = this.#last ?? {};
		if (target instanceof Node && menu.contains(target))
			this.#until = performance.now() + TWICE.within;
	}

	readonly take = (e: MouseEvent): void => {
		const last = this.#last;
		const isSecond =
			last !== null &&
			performance.now() < this.#until &&
			Math.hypot(e.clientX - last.clientX, e.clientY - last.clientY) < TWICE.beside;
		if (isSecond) {
			e.preventDefault();
			e.stopImmediatePropagation();
		} else if (e.type === 'pointerdown') {
			this.#last = e as PointerEvent;
			this.#until = 0;
		}
	};
}

/** Begin, until the function that is given back is called. */
export function startFlowing(): () => void {
	const second = new SecondPress();
	for (const name of PRESSES) addEventListener(name, second.take, { capture: true });
	const states = new MutationObserver((changes) => {
		for (const menu of new Set(changes.map(({ target }) => target as HTMLElement))) {
			if (menu.dataset.state !== 'open') second.closed(menu);
			const button = buttonOf(menu) ?? buttons.get(menu);
			if (!menu.dataset.flows || !button) continue;
			if (menu.dataset.state === 'open') {
				if (menu.dataset.flows !== 'closes') continue;
				for (const moving of menu.getAnimations({ subtree: true })) moving.cancel();
				begin(menu);
			} else {
				menu.dataset.flows = 'closes';
				close(menu, button);
			}
		}
	});
	/** A button that has closed its menu no longer says which one it was. */
	const buttons = new WeakMap<HTMLElement, HTMLElement>();
	const comings = new MutationObserver((changes) => {
		for (const { addedNodes } of changes)
			for (const node of addedNodes) {
				if (!(node instanceof HTMLElement)) continue;
				const menu = node.matches(HANGS) ? node : node.querySelector<HTMLElement>(HANGS);
				if (!menu) continue;
				states.observe(menu, { attributes: true, attributeFilter: ['data-state'] });
				const button = buttonOf(menu);
				if (!button || isLessMotion()) continue;
				buttons.set(menu, button);
				begin(menu);
			}
	});
	comings.observe(document.body, { childList: true });
	return () => {
		comings.disconnect();
		states.disconnect();
		for (const name of PRESSES) removeEventListener(name, second.take, { capture: true });
	};
}
