import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { engine, reading } = vi.hoisted(() => ({
	engine: { absence: null as object | null, failure: null as { trouble: string } | null },
	reading: { busy: false, picturesAway: null as object | null },
}));
vi.mock('./engine.svelte.ts', () => ({ engine }));
vi.mock('./reading.svelte.ts', () => ({ reading }));

const { awayInWords } = await import('./away-in-words.ts');

/** Something that is away since then, on a clock where it is ten past eight in the evening of 26 December. */
const since = (hours: number, minutes: number, day = 26) => ({
	since: new Date(2026, 11, day, hours, minutes).getTime(),
	isTried: false,
});

beforeEach(() => {
	vi.useFakeTimers({ now: new Date(2026, 11, 26, 20, 10) });
	Object.assign(engine, { absence: since(19, 45), failure: { trouble: 'unreachable' } });
	Object.assign(reading, { busy: false, picturesAway: null });
});
afterEach(() => {
	vi.useRealTimers();
});

describe('something that is away', () => {
	it('is a server that does not answer, and what the app does about it', () => {
		expect(awayInWords(false)).toEqual({
			why: 'unreachable',
			absence: engine.absence,
			title: 'The server has not answered since 7:45\u00a0PM',
			about: 'The app tries again by itself until the server is back.',
		});
		reading.busy = true;
		expect(awayInWords(false).about).toMatch(/goes on reading as soon as the server is back\.$/);
	});

	it.each([
		['busy', 'The server has not been able to read since 7:45\u00a0PM'],
		['closed', 'The server has not let this app in since 7:45\u00a0PM'],
		['answer', 'No server that can read pages has been there since 7:45\u00a0PM'],
		['network', 'The download was cut off at 7:45\u00a0PM'],
	])('has its own words for “%s”', (trouble, title) => {
		engine.failure = { trouble };
		expect(awayInWords(false)).toMatchObject({ why: trouble, title });
	});

	it('is a server that does not answer where it is not known what is wrong with it', () => {
		for (const failure of [null, { trouble: 'memory' }]) {
			engine.failure = failure;
			expect(awayInWords(false).why).toBe('unreachable');
		}
	});

	it('is told with what a broken download has kept, whether pages wait for it or not', () => {
		engine.failure = { trouble: 'network' };
		for (reading.busy of [false, true])
			expect(awayInWords(false).about).toMatch(/^What has arrived is kept\./);
	});

	it('is the archive with its pictures, with its own time, also while the server is away', () => {
		Object.assign(reading, { busy: true, picturesAway: since(18, 39) });
		expect(awayInWords(true)).toEqual({
			why: 'pictures',
			absence: reading.picturesAway,
			title: 'Riksarkivet has sent no pictures since 6:39\u00a0PM',
			about: 'The app tries again by itself, and goes on reading as soon as they come.',
		});
		expect(awayInWords(false).absence).toBe(engine.absence);
	});

	it('has the day as well when it was not today', () => {
		engine.absence = since(23, 50, 25);
		expect(awayInWords(false).title).toBe(
			'The server has not answered since Dec 25, 2026, 11:50\u00a0PM',
		);
	});
});
