/**
 * The edge of whatever the pointer is near shines: of bars, panels, the page's dock, menus, windows and notices alike. Each
 * lit edge is a line one pixel thick that lies over it and is drawn once: it is only moved, stretched and made fainter. A
 * light that was painted with the panels took half of the frames from a computer without a graphics card.
 */

/** As far as the light reaches, in pixels. */
const REACH = 190;
/** The corners are round: a line ends before them. */
const CORNER = 8;
/** What lies over the page. While a window is open, only it has a light. */
const WINDOWS = ':is([role=dialog],[role=alertdialog]).shadow-float:not(.unfolds)';
const OVER = 'body > [data-bits-floating-content-wrapper] > .unfolds';
const SURFACES = `.sheet,[data-stage],[data-dock],[data-tour],[data-sonner-toast],[data-engine-notice],${OVER}`;

interface Box {
	left: number;
	top: number;
	right: number;
	bottom: number;
}

/** A line along an edge: where it lies, and how long it is. */
export interface Lit {
	x: number;
	y: number;
	long: number;
	isUpright: boolean;
	/** How bright, from 0 to 1. */
	bright: number;
}

/** The edges of a box that the light at this point reaches. */
export function litEdges(box: Box, x: number, y: number): Lit[] {
	const edge = (isUpright: boolean, across: number, from: number, to: number): Lit[] => {
		const [along, away] = isUpright ? [y, Math.abs(x - across)] : [x, Math.abs(y - across)];
		const start = Math.max(from + CORNER, along - REACH);
		const long = Math.min(to - CORNER, along + REACH) - start;
		if (away >= REACH || long <= 0) return [];
		const [left, top] = isUpright ? [across, start] : [start, across];
		return [{ x: left, y: top, long, isUpright, bright: 1 - away / REACH }];
	};
	return [
		...edge(false, box.top, box.left, box.right),
		...edge(false, box.bottom - 1, box.left, box.right),
		...edge(true, box.left, box.top, box.bottom),
		...edge(true, box.right - 1, box.top, box.bottom),
	];
}

/** Begin, until the signal. */
export function startEdges(signal: AbortSignal): void {
	const lines: HTMLElement[] = [];
	let frame = 0;
	let pointer: { x: number; y: number } | null = null;

	function line(i: number): HTMLElement {
		if (!lines[i]) {
			lines[i] = document.createElement('i');
			lines[i].className = 'lit-line print:hidden';
			lines[i].ariaHidden = 'true';
			document.body.append(lines[i]);
		}
		return lines[i];
	}

	function draw(): void {
		frame = 0;
		const windows = document.querySelectorAll(WINDOWS);
		const surfaces = windows.length > 0 ? windows : document.querySelectorAll(SURFACES);
		const over = [...document.querySelectorAll(OVER)].map((one) => one.getBoundingClientRect());
		const lit: Lit[] = [];
		const { x, y } = pointer ?? { x: NaN, y: NaN };
		for (const surface of pointer ? surfaces : []) {
			const edges = litEdges(surface.getBoundingClientRect(), x, y);
			// The line of a panel is not to cross a menu that lies over it.
			const isMenu = surface.matches('.unfolds');
			lit.push(
				...(isMenu ? edges : edges.filter((edge) => !over.some((box) => crosses(edge, box)))),
			);
		}
		lit.forEach(({ x, y, long, isUpright, bright }, i) => {
			const { style } = line(i);
			const turn = isUpright ? 'translateX(1px) rotate(90deg) ' : '';
			style.transform = `translate(${x}px, ${y}px) ${turn}scaleX(${long / (2 * REACH)})`;
			style.opacity = `${bright}`;
		});
		for (const rest of lines.slice(lit.length)) rest.style.opacity = '0';
	}

	const ask = (): void => void (frame ||= requestAnimationFrame(draw));
	const quietly = { signal, capture: true, passive: true };
	addEventListener(
		'pointermove',
		({ clientX, clientY, pointerType }: PointerEvent) => {
			pointer = pointerType === 'mouse' ? { x: clientX, y: clientY } : null;
			ask();
		},
		quietly,
	);
	const leave = (): void => {
		pointer = null;
		ask();
	};
	document.documentElement.addEventListener('pointerleave', leave, quietly);
	signal.addEventListener('abort', () => {
		cancelAnimationFrame(frame);
		for (const one of lines) one.remove();
	});
}

const crosses = ({ x, y, long, isUpright }: Lit, box: Box): boolean =>
	x < box.right &&
	y < box.bottom &&
	x + (isUpright ? 1 : long) > box.left &&
	y + (isUpright ? long : 1) > box.top;
