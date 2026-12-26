import { flushSync } from 'svelte';
import { expect, it, vi } from 'vitest';
import { timeSteps } from './steps.svelte.ts';

it('the steps of a piece of work are timed while it goes from one to the next', () => {
	let now = 0;
	vi.spyOn(performance, 'now').mockImplementation(() => now);
	let step = $state<string | null>(null);
	const to = (next: string | null, at: number) => {
		now = at;
		step = next;
		flushSync();
	};
	const end = timeSteps(() => step);
	flushSync();
	to('download', 100);
	to('session', 400.4);
	to('download', 500);
	to(null, 600);
	to('warmup', 700);
	now = 1000;
	// The last one is over with the work; what comes after that is none of it.
	expect(end()).toEqual({ download: 400, session: 100, warmup: 300 });
	to('session', 2000);
	now = 3000;
	expect(end()).toEqual({ download: 400, session: 100, warmup: 300 });
	vi.restoreAllMocks();
});
