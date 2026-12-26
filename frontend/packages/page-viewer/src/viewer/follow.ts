/** Further than this it is no click that shook, in CSS pixels. A finger or a pen shakes more. */
const CLICK = { mouse: 3, touch: 8, pen: 8 } as const;

/**
 * Follow the pointer that was pressed on `from` until it is let go of. `onend(false)`: the person thought better of it,
 * by Escape or by a second finger, which zooms. A press that does not move stays a click.
 */
export function follow(
	{ clientX, clientY, pointerId, pointerType }: PointerEvent,
	from: HTMLElement,
	{ onmove, onend }: { onmove: (e: PointerEvent) => void; onend: (isMeant: boolean) => void },
): void {
	const gone = new AbortController();
	const { signal } = gone;
	const least = CLICK[pointerType as keyof typeof CLICK] ?? CLICK.mouse;
	let now: 'pressed' | 'pulled' | 'given up' = 'pressed';

	const giveUp = (): void => {
		const was = now;
		now = 'given up';
		if (was === 'pulled') onend(false);
	};

	from.setPointerCapture(pointerId);
	from.addEventListener(
		'pointermove',
		(e) => {
			if (e.pointerId !== pointerId || now === 'given up') return;
			if (now === 'pressed' && Math.hypot(e.clientX - clientX, e.clientY - clientY) < least) return;
			now = 'pulled';
			onmove(e);
		},
		{ signal },
	);
	from.addEventListener(
		'pointerup',
		(e) => {
			if (e.pointerId !== pointerId) return;
			gone.abort();
			if (now === 'pressed') return;
			// The click that the browser makes of it is none.
			const swallow = (click: Event) => click.stopImmediatePropagation();
			from.addEventListener('click', swallow, { capture: true });
			setTimeout(() => from.removeEventListener('click', swallow, { capture: true }));
			if (now === 'pulled') onend(true);
		},
		{ signal },
	);
	// The browser took it away, or what was pressed is gone: the window hears of both.
	window.addEventListener(
		'lostpointercapture',
		(e) => {
			if (e.pointerId !== pointerId) return;
			gone.abort();
			giveUp();
		},
		{ signal, capture: true },
	);
	window.addEventListener('pointerdown', giveUp, { signal, capture: true });
	window.addEventListener(
		'keydown',
		(e) => {
			if (e.key !== 'Escape' || now === 'given up') return;
			e.preventDefault();
			e.stopPropagation();
			giveUp();
		},
		{ signal, capture: true },
	);
}
