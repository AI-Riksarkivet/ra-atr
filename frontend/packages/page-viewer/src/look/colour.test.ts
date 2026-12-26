import { describe, expect, it } from 'vitest';
import { hexOf, hsvOf, inkOn, readHex } from './colour.ts';

describe('a colour', () => {
	it.each([
		['#ff0000', [0, 100, 100]],
		['#00ff00', [120, 100, 100]],
		['#0000ff', [240, 100, 100]],
		['#ff00ff', [300, 100, 100]],
		['#808000', [60, 100, 50.2]],
		['#ffffff', [0, 0, 100]],
		['#000000', [0, 0, 0]],
	])('%s has its hue, saturation and brightness', (hex, expected) => {
		hsvOf(hex).forEach((value, i) => expect(value).toBeCloseTo(expected[i]!, 1));
	});

	it('comes back the same from them', () => {
		for (let n = 0; n < 0xffffff; n += 65_521) {
			const hex = `#${n.toString(16).padStart(6, '0')}`;
			expect(hexOf(hsvOf(hex))).toBe(hex);
		}
	});

	it('is the same at both ends of the hues', () => {
		expect(hexOf([360, 80, 90])).toBe(hexOf([0, 80, 90]));
	});
});

describe('a colour that is written', () => {
	it.each([
		['#E0A020', '#e0a020'],
		[' e0a020 ', '#e0a020'],
		['#abc', '#aabbcc'],
		['amber', null],
		['#12345', null],
		['', null],
	])('"%s" is read as %s', (written, hex) => expect(readHex(written)).toBe(hex));
});

it('writes in black on light colours and in white on dark ones', () => {
	expect(['#ffffff', '#e0a020', '#6a4ce2', '#000000'].map(inkOn)).toEqual([
		'#000000',
		'#000000',
		'#ffffff',
		'#ffffff',
	]);
});
