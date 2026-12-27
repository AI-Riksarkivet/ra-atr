/**
 * Whether the screen stood still while a model computed. A graphics card draws nothing for as long as it computes one
 * piece of work, so that a slow one which is handed too much at once stops the whole computer. It is noted, so that a
 * report from such a computer tells it.
 */
import type { Facts } from '#lib/log/note.ts';
import type { Place } from './fit.ts';

/** Nobody minds a shorter one. In milliseconds. */
const LONG = 500;

/** Watches the screen where the model computes on the graphics card. What it gives ends that, and tells the longest. */
export function watchScreen(on: Place | null | undefined): () => Pick<Facts, 'stillSeconds'> {
	if (on !== 'card' && on !== 'builtIn') return () => ({});
	let longest = 0;
	let last = performance.now();
	const look = () => {
		const now = performance.now();
		longest = Math.max(longest, now - last);
		last = now;
	};
	const draw = () => {
		look();
		frame = requestAnimationFrame(draw);
	};
	// Of a window that nobody sees nothing is drawn.
	const pass = () => void (last = performance.now());
	document.addEventListener('visibilitychange', pass);
	let frame = requestAnimationFrame(draw);
	return () => {
		if (!document.hidden) look();
		cancelAnimationFrame(frame);
		document.removeEventListener('visibilitychange', pass);
		return longest < LONG ? {} : { stillSeconds: Math.round(longest / 100) / 10 };
	};
}
