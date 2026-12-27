import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { lookingOften, tellsLate } from './waiting';

/** A browser that looks every so many milliseconds, and whenever the card is given something. */
function browser(every: number, { wakes = 0 } = {}) {
	let done: (() => void)[] = [];
	let busy = wakes;
	const look = (): undefined => {
		if (performance.now() < busy) return;
		for (const tell of done) tell();
		done = [];
	};
	setInterval(look, every);
	const submit = vi.fn(look);
	const onSubmittedWorkDone = () => new Promise<undefined>((resolve) => done.push(() => resolve(undefined)));
	return { submit, onSubmittedWorkDone, work: (ms: number) => (busy = performance.now() + ms) };
}

describe('a browser that tells late that the card is done', () => {
	beforeEach(() => void vi.useFakeTimers());
	afterEach(() => void vi.useRealTimers());

	const after = async <T>(ms: number, asked: Promise<T>) => {
		await vi.advanceTimersByTimeAsync(ms);
		return Promise.race([asked, 'nothing yet']);
	};

	it('is known by how long it takes to tell of nothing', async () => {
		expect(await after(1000, tellsLate(browser(100)))).toBe(true);
		expect(await after(1000, tellsLate(browser(2)))).toBe(false);
	});

	it('is not one whose card had to wake up first', async () => {
		expect(await after(1000, tellsLate(browser(2, { wakes: 140 })))).toBe(false);
	});

	it('is made to look for as long as somebody waits', async () => {
		const { work, submit, ...queue } = browser(100);
		const wait = () => {
			work(10);
			return queue.onSubmittedWorkDone();
		};
		expect(await after(50, wait())).toBe('nothing yet');
		await vi.advanceTimersByTimeAsync(100);
		expect(await after(14, lookingOften({ submit, ...queue }, wait))).toBeUndefined();
		submit.mockClear();
		await vi.advanceTimersByTimeAsync(1000);
		expect(submit).not.toHaveBeenCalled();
	});

	it('is let alone also when the work fails', async () => {
		const { submit, onSubmittedWorkDone } = browser(100);
		const fails = lookingOften({ submit, onSubmittedWorkDone }, () => Promise.reject(new Error('no')));
		await expect(fails).rejects.toThrow('no');
		await vi.advanceTimersByTimeAsync(1000);
		expect(submit).not.toHaveBeenCalled();
	});
});
