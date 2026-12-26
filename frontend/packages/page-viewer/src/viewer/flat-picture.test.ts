import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FlatPicture } from './flat-picture.ts';

/** What was drawn, in its order. */
let drawn: string[];

class Canvas extends EventTarget {
	readonly name: string;
	width = 1;
	height = 1;
	next: Canvas | null = null;
	constructor(name: string) {
		super();
		this.name = name;
	}
	getContext = () => ({
		setTransform() {},
		clearRect() {},
		drawImage: () => drawn.push(this.name),
	});
	cloneNode = () => new Canvas('over');
	after = (next: Canvas) => (this.next = next);
	removeAttribute() {}
	remove() {}
}

/** A picture on its canvas, with a mark over it, drawn once. */
async function shown() {
	const canvas = new Canvas('picture');
	const picture = new FlatPicture(canvas as unknown as HTMLCanvasElement);
	await picture.showStill({ width: 40, height: 30 } as ImageBitmap, new Blob(), () => true);
	picture.addPainter(() => drawn.push('mark'));
	expect(drawn.splice(0)).toEqual(['picture', 'mark']);
	return { picture, canvases: [canvas, canvas.next!] };
}

beforeEach(() => {
	drawn = [];
	vi.stubGlobal('window', { devicePixelRatio: 1 });
	vi.stubGlobal('requestAnimationFrame', (draw: () => void) => {
		draw();
		return 0;
	});
	vi.stubGlobal('cancelAnimationFrame', () => {});
});
afterEach(() => vi.unstubAllGlobals());

it('draws the page again when the browser has emptied a canvas', async () => {
	const { picture, canvases } = await shown();
	for (const canvas of canvases) {
		canvas.dispatchEvent(new Event('contextrestored'));
		expect(drawn.splice(0)).toEqual(['picture', 'mark']);
	}
	picture.close();
	canvases[0]!.dispatchEvent(new Event('contextrestored'));
	expect(drawn).toEqual([]);
});
