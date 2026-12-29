// @vitest-environment node
/** When the words of the open page are laid on its ink, and what they show until then. The worker is a stand-in. */
import { beforeEach, expect, it, vi } from 'vitest';
import type { ImageDocument, Line } from '#lib/types.ts';
import type { PlacesAnswer, PlacesAsk } from '../../worker-word-places.ts';

const { library, asked } = vi.hoisted(() => ({
	library: {
		page: vi.fn((_: string): unknown => ({})),
		picture: vi.fn(async (): Promise<Blob | null> => new Blob()),
		keepFound: vi.fn(),
	},
	asked: [] as PlacesAsk[],
}));
vi.mock('#lib/library/library.svelte.ts', () => ({ library }));

/** It lays the words of a line side by side, ten pixels each, and knows no place for a word with a `?`. */
class InkWorker extends EventTarget {
	onmessage?: (e: { data: PlacesAnswer }) => void;
	onerror?: () => void;
	terminate = vi.fn();
	postMessage(ask: PlacesAsk): void {
		asked.push(ask);
		if (ask.lines.some(({ words }) => words.includes('breaks'))) {
			queueMicrotask(() => this.onerror?.());
			return;
		}
		const places = ask.lines.map(({ words }) =>
			words.map((word, i) => (word.includes('?') ? null : { x: 10 * i, y: 1, w: 9, h: 5 })),
		);
		queueMicrotask(() => this.onmessage?.({ data: { id: ask.id, places } }));
	}
}
vi.stubGlobal('Worker', InkWorker);

const { wordPlaces } = await import('./word-places.svelte.ts');

const line = (id: number, text: string, over: Partial<Line> = {}): Line => ({
	id,
	text,
	bbox: { x: 0, y: 10 * id, w: 100, h: 8, confidence: 1 },
	confidence: 1,
	complete: true,
	...over,
});

const page = (...lines: Line[]): ImageDocument =>
	({
		id: 'V/1',
		lines,
		groups: [{ id: 'a', name: 'a', lineIds: lines.map(({ id }) => id), collapsed: false }],
	}) as unknown as ImageDocument;

const placesOf = ({ words = [] }: Line) => words.map(({ bbox }) => [bbox.x, bbox.w]);

beforeEach(() => {
	asked.length = 0;
	vi.clearAllMocks();
});

it('gives the words of every line their places, and asks no more after that', async () => {
	const doc = page(line(1, 'Kära Syster'), line(2, 'och ? Broder'), line(3, ''));
	await wordPlaces.place(doc);
	expect(placesOf(doc.lines[0])).toEqual([
		[0, 9],
		[10, 9],
	]);
	expect(placesOf(doc.lines[1])).toEqual([
		[0, 9],
		[0, 0],
		[20, 9],
	]);
	expect(doc.lines.map(({ placed }) => placed)).toEqual([true, true, undefined]);
	expect(library.keepFound).toHaveBeenCalledWith(doc);
	expect(doc.lines.slice(0, 2).map(({ words }) => Object.isFrozen(words))).toEqual([true, true]);
	await wordPlaces.place(doc);
	expect(asked).toHaveLength(1);
});

it('is at work on a page once at a time', async () => {
	const doc = page(line(1, 'Kära Syster'));
	void wordPlaces.place(doc);
	// Whoever asks meanwhile waits for the same.
	await wordPlaces.place(doc);
	expect([asked.length, doc.lines[0].placed]).toEqual([1, true]);
});

it('lays a corrected line on the ink again, and the others stay where they are', async () => {
	const at = (x: number) => ({ x, y: 0, w: 7, h: 7 });
	const words = [
		{ text: 'Kära', bbox: at(500) },
		{ text: 'Syster', bbox: at(600) },
	];
	const corrected = line(1, 'Kära Syster', { words, placed: true, stale: true });
	const other = line(2, 'Kära Syster', { words: structuredClone(words), placed: true });
	await wordPlaces.place(page(corrected, other));
	// All of them tell how wide this hand writes.
	expect(asked[0].lines).toHaveLength(2);
	expect([placesOf(corrected), corrected.stale]).toEqual([
		[
			[0, 9],
			[10, 9],
		],
		undefined,
	]);
	expect(placesOf(other)).toEqual([
		[500, 7],
		[600, 7],
	]);
});

it('says where a line stands that a person has written, once its words are found', async () => {
	const nobody = { x: 0, y: 18, w: 100, h: 2, confidence: 0 };
	const written = (): Line => line(2, 'och ? Broder', { edited: true, bbox: { ...nobody } });
	const doc = page(line(1, 'Kära Syster'), written(), line(3, 'Kära Syster'));
	await wordPlaces.place(doc);
	expect(doc.lines[1].bbox).toEqual({ x: 0, y: 1, w: 29, h: 5, confidence: 0 });
	// What a detector has drawn stays, and in the block of a page reader a line has the block's box.
	expect(doc.lines[0].bbox).toEqual({ x: 0, y: 10, w: 100, h: 8, confidence: 1 });
	const read = page(written());
	Object.assign(read.groups[0], { reader: true, rect: { x: 0, y: 0, w: 100, h: 100 } });
	read.lines[0].words = [{ text: 'och', bbox: { x: 5, y: 5, w: 5, h: 5 } }];
	await wordPlaces.place(read);
	expect([read.lines[0].placed, read.lines[0].bbox]).toEqual([true, nobody]);
});

it('goes over a line once more that was corrected while it was at work', async () => {
	const doc = page(line(1, 'Kära Svster'));
	library.picture.mockImplementationOnce(async () => {
		Object.assign(doc.lines[0], { text: 'Kära lilla Syster', stale: true });
		return new Blob();
	});
	await wordPlaces.place(doc);
	expect(asked.map(({ lines }) => lines[0].words.length)).toEqual([2, 3]);
	expect(doc.lines[0].words?.map(({ text }) => text)).toEqual(['Kära', 'lilla', 'Syster']);
	expect([doc.lines[0].placed, doc.lines[0].stale]).toEqual([true, undefined]);
});

it('leaves a page alone that is not open any more', async () => {
	library.page.mockReturnValueOnce(undefined);
	const doc = page(line(1, 'Kära'));
	await wordPlaces.place(doc);
	expect([asked.length, doc.lines[0].placed]).toEqual([0, undefined]);
});

it('ends quietly without a picture, and tries again the next time', async () => {
	library.picture.mockResolvedValueOnce(null);
	const doc = page(line(1, 'Kära Syster'));
	await wordPlaces.place(doc);
	expect([asked.length, doc.lines[0].placed]).toEqual([0, undefined]);
	expect(library.keepFound).not.toHaveBeenCalled();
	await wordPlaces.place(doc);
	expect(doc.lines[0].placed).toBe(true);
});

it('ends quietly when its worker breaks, and starts another', async () => {
	const doc = page(line(1, 'Kära breaks'));
	await wordPlaces.place(doc);
	expect([asked.length, doc.lines[0].placed]).toEqual([1, undefined]);
	doc.lines[0].text = 'Kära Syster';
	await wordPlaces.place(doc);
	expect(doc.lines[0].placed).toBe(true);
});
