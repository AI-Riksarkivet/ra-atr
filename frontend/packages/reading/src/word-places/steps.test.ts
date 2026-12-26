import { afterEach, expect, it, vi } from 'vitest';
import { draw } from './fixtures.ts';
import { placeInTurn, placeOnPage } from './page.ts';
import { allOf, each, inTurn } from './steps.ts';

/** Each of its steps takes 20 ms. */
let now = 0;
const doubled = (done: number[]) =>
	each([1, 2, 3, 4, 5], (one) => {
		now += 20;
		done.push(one);
		return one * 2;
	});
afterEach(() => vi.restoreAllMocks());

it('does all steps at once', () => {
	const done: number[] = [];
	const steps = doubled(done);
	expect(done).toEqual([]);
	expect(allOf(steps)).toEqual([2, 4, 6, 8, 10]);
	expect(done).toEqual([1, 2, 3, 4, 5]);
});

it('pauses whenever the window has waited for a while', async () => {
	vi.spyOn(performance, 'now').mockImplementation(() => now);
	const done: number[] = [];
	const seen: number[][] = [];
	const pause = async () => {
		seen.push([...done]);
		now += 500;
	};
	expect(await inTurn(doubled(done), pause)).toEqual([2, 4, 6, 8, 10]);
	expect(seen).toEqual([
		[1, 2],
		[1, 2, 3, 4],
	]);
});

it('stops where its pause does', async () => {
	vi.spyOn(performance, 'now').mockImplementation(() => now);
	const done: number[] = [];
	const stopped = inTurn(doubled(done), () => Promise.reject(new Error('gone')));
	await expect(stopped).rejects.toThrow('gone');
	expect(done).toEqual([1, 2]);
});

it('places the same words in turn as at once', async () => {
	const { page, lines } = draw({});
	const known = lines.map(({ words, outline }) => ({ words, outline }));
	const placed = placeOnPage(page, known);
	vi.spyOn(performance, 'now').mockImplementation(() => (now += 20));
	const pause = vi.fn(async () => {});
	expect(await placeInTurn(page, known, pause)).toEqual(placed);
	expect(pause.mock.calls.length).toBeGreaterThan(lines.length);
});
