import { describe, expect, it } from 'vitest';
import type { Rect } from '@ra-atr/document';
import { passedOver } from './skipped.ts';
import { draw, type Drawn } from './word-places/fixtures.ts';
import type { Gray } from './word-places/ink.ts';

/** Two drawn sheets, one above the other, and where the words of each stand. */
function pageOf(...sheets: Drawn[]): { page: Gray; words: Rect[][] } {
	const { width, height } = sheets[0]!.page;
	const data = new Uint8Array(width * height * sheets.length);
	sheets.forEach(({ page }, i) => data.set(page.data, i * width * height));
	const words = sheets.map(({ lines }, i) =>
		lines.flatMap(({ boxes }) => boxes.map((box) => ({ ...box, y: box.y + i * height }))),
	);
	return { page: { data, width, height: height * sheets.length }, words };
}

describe('the share of a page that was passed over', () => {
	const { page, words } = pageOf(draw({}), draw({}));

	it('is nothing where each row has its words', () => {
		expect(passedOver(page, words.flat())).toBe(0);
	});

	it('is the height of the writing without any, at the top of the page or at its foot', () => {
		for (const half of words) {
			const share = passedOver(page, half)!;
			expect(share).toBeGreaterThan(0.1);
			expect(share).toBeLessThan(0.5);
		}
	});

	it('is nothing where the rest of the page is empty, or has only ruled lines', () => {
		const half = pageOf(draw({}), draw({ text: [] }));
		expect(passedOver(half.page, half.words.flat())).toBe(0);
		const { data, width, height } = half.page;
		for (let x = 40; x < width; x += 90)
			for (let y = height / 2; y < height; y++) data.fill(60, y * width + x, y * width + x + 4);
		expect(passedOver(half.page, half.words.flat())).toBe(0);
	});

	it('is not told by a word or two, nor of a picture that is too small', () => {
		expect(passedOver(page, words[0]!.slice(0, 2))).toBeNull();
		const small = draw({});
		expect(passedOver(small.page, words[0]!)).toBeNull();
	});
});
