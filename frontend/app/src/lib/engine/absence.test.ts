import { beforeEach, expect, it, vi } from 'vitest';
import { Absence } from './absence.svelte.ts';

const waits: { after: number; end: () => void }[] = [];
vi.mock('./pause.ts', () => ({
	waitAfter: (tries: number) => tries,
	pause: (after: number, signal: AbortSignal) =>
		new Promise<void>((resolve) => {
			waits.push({ after, end: resolve });
			signal.addEventListener('abort', () => resolve());
		}),
}));

beforeEach(() => void (waits.length = 0));

it('is waited through for longer each time, and tried again between', async () => {
	const absence = new Absence();
	for (const after of [1, 2, 3]) {
		expect(absence.isTried).toBe(true);
		const waited = absence.wait();
		expect([absence.isTried, waits.at(-1)!.after]).toEqual([false, after]);
		waits.at(-1)!.end();
		expect(await waited).toBe(true);
	}
	expect(absence.isTried).toBe(true);
});

it('is tried again at once when somebody wants that', async () => {
	const absence = new Absence();
	const waited = absence.wait();
	absence.tryNow();
	expect(await waited).toBe(true);
	expect(absence.isTried).toBe(true);
});

it('is waited through no longer once it has ended', async () => {
	const absence = new Absence();
	const waited = absence.wait();
	absence.end();
	expect(await waited).toBe(false);
	// It may have ended while it was tried again.
	expect(await absence.wait()).toBe(false);
	expect(waits).toHaveLength(1);
});
