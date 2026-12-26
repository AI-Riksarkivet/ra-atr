import { expect, it } from 'vitest';
import { scaleOf } from './pdf-scale.ts';

const drawn = (width: number, height: number) => {
	const scale = scaleOf({ width, height });
	return [Math.round(width * scale), Math.round(height * scale)];
};

it('draws a page as fine as text is scanned: 300 dots an inch', () => {
	expect(drawn(595.28, 841.89)).toEqual([2480, 3508]);
	expect(drawn(842, 595)).toEqual([3508, 2479]);
});

it('draws a small one finer, so that there is something to read', () => {
	expect(drawn(210, 297)).toEqual([2121, 3000]);
	expect(drawn(30, 20)).toEqual([3000, 2000]);
});

it('draws a large one as fine as a canvas can hold on every device', () => {
	for (const size of [
		[2480, 3508],
		[14_400, 14_400],
	]) {
		const [width, height] = drawn(size[0], size[1]);
		expect(width * height).toBeLessThanOrEqual(4096 * 4096);
		expect(width * height).toBeGreaterThan(15_000_000);
		expect(width / height).toBeCloseTo(size[0] / size[1], 2);
	}
	expect(drawn(100, 14_400)).toEqual([114, 16_384]);
});
