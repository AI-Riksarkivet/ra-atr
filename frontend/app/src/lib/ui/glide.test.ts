import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Glide } from './glide.ts';

let isLess = false;
beforeEach(() => {
	isLess = false;
	vi.stubGlobal('innerWidth', 1000);
	vi.stubGlobal('innerHeight', 800);
	vi.stubGlobal('matchMedia', () => ({ matches: isLess }));
});
afterEach(() => vi.unstubAllGlobals());

const aWhile = () => new Promise((go) => setTimeout(go));

/** A view 100 high, with pages 10 high that are at the heights given. */
function gallery(at: Record<string, number>) {
	const boxOf = (top: number, high: number) => ({ left: 0, top, bottom: top + high });
	const pages = Object.keys(at).map((id) => {
		const animate = vi.fn(() => ({ cancel: vi.fn() }));
		return { dataset: { glides: id }, animate, getBoundingClientRect: () => boxOf(at[id], 10) };
	});
	const view = { getBoundingClientRect: () => boxOf(0, 100), querySelectorAll: () => pages };
	const framesOf = (id: string) =>
		pages
			.find(({ dataset }) => dataset.glides === id)!
			.animate.mock.calls.map(([first]: unknown[]) => first);
	return { glide: new Glide(() => view as unknown as Element), framesOf };
}

it('moves a page from where it was, and leaves the others alone', async () => {
	const at = { a: 0, b: 20 };
	const { glide, framesOf } = gallery(at);
	glide.to(at);
	at.b = 50;
	await aWhile();
	expect(framesOf('b')).toEqual([[{ transform: 'translate(0px, -30px)' }, { transform: 'none' }]]);
	expect(framesOf('a')).toEqual([]);
});

it('lets what comes from out of view in softly, and spends nothing on what is out of view', async () => {
	const at = { far: 5000, gone: 20 };
	const { glide, framesOf } = gallery(at);
	glide.to(at);
	[at.far, at.gone] = [20, 5000];
	await aWhile();
	expect(framesOf('far')).toEqual([[{ opacity: 0 }, {}]]);
	expect(framesOf('gone')).toEqual([]);
});

it('stands still for whoever has asked for less motion', async () => {
	isLess = true;
	const at = { a: 0 };
	const { glide, framesOf } = gallery(at);
	glide.to(at);
	at.a = 50;
	await aWhile();
	expect(framesOf('a')).toEqual([]);
});

it('leaves the pages under the hand of whoever pulls at the window', async () => {
	const at = { a: 0 };
	const { glide, framesOf } = gallery(at);
	glide.to(at);
	await aWhile();
	vi.stubGlobal('innerWidth', 900);
	glide.to(at);
	at.a = 50;
	await aWhile();
	expect(framesOf('a')).toEqual([]);
});
