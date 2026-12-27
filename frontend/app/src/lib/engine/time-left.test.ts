import { afterEach, describe, expect, it } from 'vitest';
import { setLocale } from '#lib/i18n.svelte.ts';
import { inWords, leftInWords, timeLeft } from './time-left.ts';

const SECOND = 1000;
const MINUTE = 60 * SECOND;

describe('the time that is left', () => {
	it('is not told before three scans are read', () => {
		expect(timeLeft([], 40, 0)).toBeNull();
		expect(timeLeft([], 40, MINUTE)).toBeNull();
		expect(timeLeft([2 * SECOND, 2 * SECOND], 40, 0)).toBeNull();
		expect(timeLeft([2 * SECOND, 2 * SECOND, 2 * SECOND], 40, 0)).not.toBeNull();
	});

	it('is told after the first one already where that has taken long', () => {
		expect(timeLeft([29 * SECOND], 40, 0)).toBeNull();
		expect(timeLeft([5 * MINUTE], 2, 0)).toBe(15 * MINUTE);
	});

	it('is what the others took, for each that waits and the one that is read', () => {
		expect(timeLeft([4000, 4000, 4000], 10, 0)).toBe(44_000);
		expect(timeLeft([4000, 3000, 5000], 10, 1000)).toBe(43_000);
	});

	it('does not count the start of the engine, which is in the first one', () => {
		expect(timeLeft([90 * SECOND, 2000, 2000], 9, 0)).toBe(20_000);
	});

	it('goes by the last twenty', () => {
		const took = [MINUTE, ...Array<number>(50).fill(MINUTE), ...Array<number>(20).fill(1000)];
		expect(timeLeft(took, 9, 0)).toBe(10_000);
		expect(timeLeft([...took, 21_000], 9, 0)).toBe(20_000);
	});

	it('does not fall below what waits when a scan takes longer than the others', () => {
		expect(timeLeft([4000, 4000, 4000], 10, MINUTE)).toBe(40_000);
		expect(timeLeft([4000, 4000, 4000], 0, MINUTE)).toBe(0);
	});

	it('is not told while a scan takes far longer than the others: something may be wrong', () => {
		expect(timeLeft([4000, 4000, 4000], 10, MINUTE + 1)).toBeNull();
		// Where each takes minutes it is no wonder.
		expect(timeLeft([MINUTE, MINUTE, MINUTE], 10, 4 * MINUTE)).toBe(10 * MINUTE);
		expect(timeLeft([MINUTE, MINUTE, MINUTE], 10, 4 * MINUTE + 1)).toBeNull();
	});
});

describe('that time in words', () => {
	afterEach(() => setLocale('en'));

	it.each([
		[0, 'less than a minute left'],
		[59 * SECOND, 'less than a minute left'],
		[MINUTE, 'about 1 min left'],
		[9.6 * MINUTE, 'about 10 min left'],
		[12.4 * MINUTE, 'about 10 min left'],
		[13 * MINUTE, 'about 15 min left'],
		[58 * MINUTE, 'about 1 hr left'],
		[96 * MINUTE, 'about 1 hr 40 min left'],
		[200 * MINUTE, 'about 3 hr 30 min left'],
		[599 * MINUTE, 'about 10 hr left'],
		[25.4 * 60 * MINUTE, 'about 25 hr left'],
	])('is rounded as nobody can know it better: %i ms', (ms, words) => {
		setLocale('en');
		expect(leftInWords(ms)).toBe(words);
	});

	it('is told in the language of the person', () => {
		setLocale('sv');
		expect(leftInWords(96 * MINUTE)).toBe('cirka 1 tim 40 min kvar');
		expect(leftInWords(10)).toBe('mindre än en minut kvar');
	});

	it('is given alone, but not where it is less than a minute', () => {
		expect(inWords(2.4 * MINUTE)).toBe('2 min');
		expect(inWords(MINUTE - 1)).toBeNull();
	});
});
