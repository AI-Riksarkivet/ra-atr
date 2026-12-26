import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const picture = { width: 1001, height: 600 } as ImageBitmap;

/** What was drawn where: the picture that was drawn, and the canvas's size. */
let drawn: { from: unknown; width: number; height: number }[];

/** A browser that goes by all pixels when it draws a picture smaller, or one that skips most. */
function browser(skips: boolean): void {
	vi.stubGlobal(
		'OffscreenCanvas',
		class {
			readonly width: number;
			readonly height: number;
			constructor(width: number, height: number) {
				this.width = width;
				this.height = height;
			}
			getContext() {
				const { width, height } = this;
				return {
					canvas: this,
					fillRect() {},
					drawImage: (from: unknown) => drawn.push({ from, width, height }),
					getImageData: () => ({ data: [skips ? 0 : 219] }),
				};
			}
		},
	);
}

/** Loaded anew: it looks once at what the browser does. */
async function halvesOf(skips: boolean) {
	browser(skips);
	vi.resetModules();
	const { Halves } = await import('./halves.ts');
	const halves = new Halves(picture, picture);
	halves.at(0.4);
	drawn = [];
	return new Halves(picture, picture);
}

beforeEach(() => {
	drawn = [];
});
afterEach(() => vi.unstubAllGlobals());

it('is the picture itself where the browser goes by all of its pixels', async () => {
	const halves = await halvesOf(false);
	for (const scale of [3, 1, 0.5, 0.1, 0]) expect(halves.at(scale)).toBe(picture);
	expect(drawn).toEqual([]);
});

it('is the picture itself as long as more than half its size is drawn', async () => {
	const halves = await halvesOf(true);
	for (const scale of [3, 1, 0.51]) expect(halves.at(scale)).toBe(picture);
	expect(drawn).toEqual([]);
});

it('is the smallest half that has a pixel for each one drawn', async () => {
	const halves = await halvesOf(true);
	expect(halves.at(0.5)).toMatchObject({ width: 501, height: 300 });
	expect(halves.at(0.26)).toMatchObject({ width: 501, height: 300 });
	expect(halves.at(0.2)).toMatchObject({ width: 251, height: 150 });
});

it('halves the half, and each only once', async () => {
	const halves = await halvesOf(true);
	const quarter = halves.at(0.2);
	expect(drawn).toEqual([
		{ from: picture, width: 501, height: 300 },
		{ from: expect.objectContaining({ width: 501 }), width: 251, height: 150 },
	]);
	expect(halves.at(0.25)).toBe(quarter);
	expect(halves.at(1)).toBe(picture);
	expect(drawn).toHaveLength(2);
});

it('comes to an end for a picture that is drawn at no size', async () => {
	const halves = await halvesOf(true);
	expect(halves.at(0)).toMatchObject({ width: 16, height: 10 });
	expect(drawn).toHaveLength(6);
});
