import { expect, it } from 'vitest';
import { makeGray, thumbnail, type Pixels } from './thumbnail.ts';

// The numbers are Pillow's (13.0): `convert('L')` and `resize((4, 3), BILINEAR)`. The networks learned from its pictures.

it('makes colours as gray as Pillow does', () => {
	const colours = [
		[255, 0, 0],
		[0, 255, 0],
		[0, 0, 255],
		[10, 20, 30],
		[255, 255, 255],
		[1, 1, 1],
	];
	const data = Uint8ClampedArray.from(colours.flatMap((colour) => [...colour, 255]));
	makeGray({ data, width: 6, height: 1 });
	expect([...data]).toEqual([76, 150, 29, 18, 255, 1].flatMap((gray) => [gray, gray, gray, 255]));
});

it('squeezes a picture as Pillow does', () => {
	const [width, height] = [9, 6];
	const gray: Pixels = { data: new Uint8ClampedArray(width * height * 4), width, height };
	for (let y = 0; y < height; y++)
		for (let x = 0; x < width; x++)
			gray.data.fill((x * 37 + y * 91) % 256, (y * width + x) * 4, (y * width + x) * 4 + 3);
	expect([...thumbnail(gray, { width: 4, height: 3 })]).toEqual([
		89, 134, 128, 96, 111, 108, 132, 128, 143, 111, 105, 150,
	]);
});
