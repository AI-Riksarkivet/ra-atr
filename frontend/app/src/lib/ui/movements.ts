/**
 * How the app answers a pointer. In a bar, a menu or a list, one light glides to what the pointer is on, where else a light
 * goes out in one place and on in another. What is chosen in a row of options stretches on its way, as a drop does.
 *
 * It listens once, for the whole app, and moves only what the browser can move without drawing the rest again. Nothing
 * runs while nobody does anything.
 */
import { startFlowing } from './flow.ts';
import { isLessMotion } from './less-motion.ts';

/** Where a light glides: what has `data-glide`, every menu, and the lines of a page. */
const PLACES = '[data-glide],[role=menu],[role=listbox],[role=tree]';
const THINGS =
	'button:not(:disabled,[aria-disabled=true]),a[href],[role=menuitem],[role=menuitemcheckbox],[role=menuitemradio],[role=option]';
/** In the lines of a page it is the whole line, whatever in it the pointer is on. */
const LINE = '[role=treeitem]';
/** They have a mark of their own that moves. */
const OPTIONS = '[role=radiogroup]';

/** The place of a thing in what it lies in, where that is scrolled. */
export function placeIn(thing: HTMLElement, place: HTMLElement) {
	const [a, b] = [thing.getBoundingClientRect(), place.getBoundingClientRect()];
	// While a menu unfolds it is smaller than it will be, and so is what is in it.
	const wide = b.width / place.offsetWidth || 1;
	const high = b.height / place.offsetHeight || 1;
	return {
		x: (a.x - b.x) / wide - place.clientLeft + place.scrollLeft,
		y: (a.y - b.y) / high - place.clientTop + place.scrollTop,
		width: a.width / wide,
		height: a.height / high,
	};
}

class Light {
	readonly #lights = new WeakMap<Element, HTMLElement>();
	#place: HTMLElement | null = null;
	#thing: Element | null = null;

	goTo(target: EventTarget | null): void {
		const at = target instanceof Element ? target : null;
		const thing = at?.closest<HTMLElement>(LINE) ?? at?.closest<HTMLElement>(THINGS) ?? null;
		const place = thing?.closest<HTMLElement>(PLACES) ?? null;
		if (!thing || !place || thing.closest(OPTIONS)) return this.leave();
		if (thing === this.#thing && place === this.#place) return;
		const light = this.#in(place);
		const comes = place !== this.#place;
		if (comes) this.leave();
		[this.#place, this.#thing] = [place, thing];
		const { x, y, width, height } = placeIn(thing, place);
		// It is there at once in a place that it was not in, and glides from there.
		light.toggleAttribute('data-comes', comes);
		light.style.translate = `${x}px ${y}px`;
		light.style.width = `${width}px`;
		light.style.height = `${height}px`;
		place.dataset.lit = '';
		light.dataset.on = '';
	}

	leave(): void {
		if (!this.#place) return;
		delete this.#place.dataset.lit;
		delete this.#lights.get(this.#place)?.dataset.on;
		this.#place = this.#thing = null;
	}

	#in(place: HTMLElement): HTMLElement {
		let light = this.#lights.get(place);
		if (!light) {
			light = document.createElement('i');
			light.className = 'glide-light';
			light.ariaHidden = 'true';
			this.#lights.set(place, light);
		}
		if (light.parentElement !== place) place.append(light);
		return light;
	}
}

/** By so many pixels a button gives way under the pointer, a small one by a smaller share of it. */
const GIVES = 5;

/** The edge of what hangs open shines where the pointer is near it (`glass.css`). */
function shine({ clientX, clientY, pointerType }: PointerEvent): void {
	if (pointerType !== 'mouse') return;
	for (const frame of document.querySelectorAll<HTMLElement>(
		'body > [data-bits-floating-content-wrapper]',
	)) {
		const { x, y } = frame.getBoundingClientRect();
		frame.style.setProperty('--near-x', `${clientX - x}px`);
		frame.style.setProperty('--near-y', `${clientY - y}px`);
	}
}

/** What is pressed gives way, and springs back when it is let go of. */
function press(target: EventTarget | null, signal: AbortSignal): void {
	const button =
		target instanceof Element ? target.closest<HTMLElement>('[data-slot=button]') : null;
	if (!button || button.matches(':disabled,[aria-disabled=true]')) return;
	const scale = `${Math.max(0.9, 1 - GIVES / button.offsetWidth)}`;
	const down = button.animate({ scale }, { duration: 90, easing: 'ease-out', fill: 'forwards' });
	const letGo = new AbortController();
	const back = (): void => {
		letGo.abort();
		const from = getComputedStyle(button).scale;
		down.cancel();
		const easing = getComputedStyle(button).getPropertyValue('--ease-spring') || 'ease-out';
		button.animate({ scale: [from, '1'] }, { duration: 380, easing });
	};
	const once = { signal: AbortSignal.any([signal, letGo.signal]), capture: true };
	for (const name of ['pointerup', 'pointercancel', 'dragstart'])
		addEventListener(name, back, once);
}

/** What is chosen now goes from one option to another. */
function stretch(target: EventTarget | null): void {
	const option = target instanceof Element ? target.closest('[data-slot=toggle-group-item]') : null;
	if (!option || option.getAttribute('data-state') === 'on' || option.matches(':disabled')) return;
	option
		.closest(OPTIONS)
		?.querySelector('[data-slot=toggle-group-indicator]')
		?.animate(
			{ scale: ['1 1', '1.14 0.86', '0.98 1.04', '1 1'] },
			{ duration: 420, easing: 'ease-out' },
		);
}

/** Begin, until the function that is given back is called. */
export function startMovements(): () => void {
	const ended = new AbortController();
	const quietly = { signal: ended.signal, capture: true, passive: true };
	const light = new Light();
	const stopFlowing = startFlowing();
	addEventListener('pointermove', shine, quietly);
	addEventListener(
		'pointerover',
		(e: PointerEvent) => (e.pointerType === 'mouse' ? light.goTo(e.target) : light.leave()),
		quietly,
	);
	// In a menu the arrow keys take it along.
	addEventListener(
		'focusin',
		({ target }) => {
			if (target instanceof Element && target.closest('[role=menu]')) light.goTo(target);
		},
		quietly,
	);
	document.documentElement.addEventListener('pointerleave', () => light.leave(), quietly);
	addEventListener(
		'pointerdown',
		({ target }) => void (isLessMotion() || press(target, ended.signal)),
		quietly,
	);
	addEventListener('click', ({ target }) => void (isLessMotion() || stretch(target)), quietly);
	return () => {
		light.leave();
		stopFlowing();
		ended.abort();
	};
}
