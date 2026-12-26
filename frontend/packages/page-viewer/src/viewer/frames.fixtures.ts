import { vi } from 'vitest';

/** A browser's animation frames, which come when they are told to. `still`: the person has asked for less motion. */
export function framesOf({ still = false } = {}) {
	const waiting = new Map<number, FrameRequestCallback>();
	let [time, last] = [1000, 0];
	vi.stubGlobal('requestAnimationFrame', (work: FrameRequestCallback) => {
		waiting.set(++last, work);
		return last;
	});
	vi.stubGlobal('cancelAnimationFrame', (id: number) => waiting.delete(id));
	vi.stubGlobal('matchMedia', () => ({ matches: still }));
	return {
		/** One frame, so many milliseconds after the last one. */
		next(since = 16): void {
			time += since;
			const now = [...waiting.values()];
			waiting.clear();
			for (const work of now) work(time);
		},
		/** All of them, until nothing asks for another; how long that took. */
		toTheEnd(since = 16): number {
			const from = time;
			while (waiting.size > 0 && time - from < 60_000) this.next(since);
			return time - from;
		},
		get isMoving(): boolean {
			return waiting.size > 0;
		},
	};
}
