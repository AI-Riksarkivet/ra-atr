// @vitest-environment node
/** How the pages of a TIFF are asked of the worker that draws them, which is a stand-in here. */
import { readFile } from 'node:fs/promises';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TiffAnswer, TiffAsk } from '../../worker-tiff.ts';
import { pagesOf } from './tiff/directory.ts';

class StandIn extends EventTarget {
	asked: TiffAsk[] = [];
	isOff = false;
	onmessage!: (event: { data: TiffAnswer }) => void;
	onerror!: (event: { message?: string }) => void;

	constructor() {
		super();
		workers.push(this);
	}
	postMessage(ask: TiffAsk): void {
		this.asked.push(ask);
	}
	terminate(): void {
		this.isOff = true;
	}
	/** Has drawn what it was asked for then. */
	answer(ask: number): void {
		const { id, at } = this.asked[ask];
		this.onmessage({ data: { id, drawn: { picture: new Blob([`at ${at}`]), full } } });
	}
}
const workers: StandIn[] = [];
/** Once so many pages were asked of the workers. */
const asked = (pages: number) =>
	vi.waitFor(() => expect(workers.flatMap((worker) => worker.asked)).toHaveLength(pages));
const full = { width: 48, height: 40 };
const wanted = { height: 440, quality: 0.8 };

let open: typeof import('./tiff.ts').open;
let file: File;

beforeEach(async () => {
	workers.length = 0;
	vi.stubGlobal('Worker', StandIn);
	vi.resetModules();
	({ open } = await import('./tiff.ts'));
	file = new File([await readFile('src/lib/paged-files/tiff/fixtures/pages.tif')], 'pages.tif');
});

describe('a TIFF', () => {
	it('has its pages drawn by one worker, each by its place in the file', async () => {
		const { count, draw } = await open(file);
		expect(count).toBe(3);
		const drawn = [draw(1, wanted), draw(3, wanted)];
		await asked(2);
		const [worker] = workers;
		const places = await pagesOf(file);
		expect(worker.asked).toMatchObject([
			{ file, at: places[0], wanted },
			{ file, at: places[2], wanted },
		]);
		// In whatever order they are done.
		worker.answer(1);
		worker.answer(0);
		const texts = (await Promise.all(drawn)).map(({ picture }) => picture.text());
		expect(await Promise.all(texts)).toEqual([`at ${places[0]}`, `at ${places[2]}`]);
		expect(workers).toHaveLength(1);
	});

	it('says why a page cannot be drawn', async () => {
		const { draw } = await open(file);
		const drawing = draw(2, wanted);
		await asked(1);
		const [worker] = workers;
		worker.onmessage({ data: { id: worker.asked[0].id, error: 'compression 6' } });
		await expect(drawing).rejects.toThrow('compression 6');
	});

	it('keeps nobody waiting for a worker that broke down, and the next page gets another', async () => {
		const { draw } = await open(file);
		const drawing = [draw(1, wanted), draw(2, wanted)];
		await asked(2);
		workers[0].onerror({ message: 'out of memory' });
		for (const each of drawing) await expect(each).rejects.toThrow('out of memory');
		expect(workers[0].isOff).toBe(true);
		const next = draw(1, wanted);
		await asked(3);
		expect(workers).toHaveLength(2);
		workers[1].answer(0);
		expect((await next).full).toEqual(full);
	});

	it('says that what draws it could not be fetched, which is no fault of the picture', async () => {
		const { draw } = await open(file);
		const drawing = draw(1, wanted);
		await asked(1);
		// A browser gives no message with it.
		workers[0].onerror({});
		await expect(drawing).rejects.toMatchObject({ why: 'unreachable' });
	});

	it('says how large its pages are without drawing them', async () => {
		const { size } = await open(file);
		expect(await size(1)).toEqual(full);
		expect(workers).toEqual([]);
	});

	it('on the disk is read once for the worker, and only when a page is drawn', async () => {
		// Made of the same module as the one that `open` knows.
		const { onDisk } = await import('#lib/disk-file.fixtures.ts');
		const { file: onIt, reads } = onDisk('pages.tif', new Uint8Array(await file.arrayBuffer()));
		const { count, draw, size } = await open(onIt);
		expect([count, await size(1)]).toEqual([3, full]);
		const isWhole = ([from, to]: [number, number]) => to - from === file.size;
		expect(reads.filter(isWhole)).toEqual([]);
		void draw(1, wanted);
		void draw(3, wanted);
		await asked(2);
		expect(reads.filter(isWhole)).toHaveLength(1);
		const [one, other] = workers[0].asked;
		expect(one.file).toBeInstanceOf(Blob);
		expect([other.file === one.file, one.file.size]).toEqual([true, file.size]);
	});

	it('is broken where it is something else', async () => {
		const text = new File(['This is only a text.'], 'brev.tif');
		await expect(open(text)).rejects.toMatchObject({ why: 'broken', file: 'brev.tif' });
	});
});
