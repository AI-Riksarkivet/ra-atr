/** How PDFs are given to pdf.js, which is a stand-in here: it draws in a browser only. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getDocument, readers } = vi.hoisted(() => ({
	getDocument: vi.fn(),
	/** The workers that were started. */
	readers: [] as { src: string; onerror?: (event: { message: string }) => void; isOff: boolean }[],
}));
vi.mock('pdfjs-dist/legacy/build/pdf.mjs', () => ({
	getDocument,
	GlobalWorkerOptions: {},
	InvalidPDFException: class extends Error {},
	PasswordException: class extends Error {},
	PDFDataRangeTransport: class {
		given: [number, string][] = [];
		constructor(readonly length: number) {}
		onDataRange(from: number, part: Uint8Array): void {
			this.given.push([from, new TextDecoder().decode(part)]);
		}
	},
	PDFWorker: { create: (its: { port: object }) => its },
}));

interface Asked {
	range: {
		length: number;
		given: [number, string][];
		requestDataRange: (from: number, to: number) => void;
	};
	worker: { port: object };
}
const asked = (call = 0) => getDocument.mock.calls[call][0] as Asked;

const destroy = vi.fn();
const answer = (promise: Promise<unknown>) => ({ promise, destroy });
const never = () => new Promise(() => {});
const file = (name = 'brev.pdf') => new File(['%PDF-1.7 and so on'], name);

let open: typeof import('./pdf.ts').open;

beforeEach(async () => {
	vi.clearAllMocks();
	vi.unstubAllGlobals();
	readers.length = 0;
	vi.stubGlobal('__PDF_BASE__', '/pdf/1/');
	vi.stubGlobal(
		'Worker',
		class extends EventTarget {
			isOff = false;
			constructor(readonly src: string) {
				super();
				readers.push(this);
			}
			terminate(): void {
				this.isOff = true;
			}
		},
	);
	getDocument.mockImplementation(() => answer(Promise.resolve({ numPages: 3 })));
	vi.resetModules();
	({ open } = await import('./pdf.ts'));
});

describe('a PDF', () => {
	it('is read by the same worker as those before it', async () => {
		expect((await open(file())).count).toBe(3);
		expect((await open(file())).count).toBe(3);
		expect(readers.map(({ src }) => src)).toEqual(['/pdf/1/pdf.worker.min.mjs']);
		expect(asked(0).worker.port).toBe(readers[0]);
		expect(asked(1).worker).toBe(asked(0).worker);
	});

	it('is given in the parts that are asked for', async () => {
		await open(file());
		const { range } = asked();
		expect(range.length).toBe(18);
		range.requestDataRange(5, 8);
		await vi.waitFor(() => expect(range.given).toEqual([[5, '1.7']]));
	});

	it('says how large a page is without drawing it: as fine as text is scanned', async () => {
		const getViewport = ({ scale }: { scale: number }) => ({
			width: 595 * scale,
			height: 842 * scale,
		});
		const getPage = vi.fn(async () => ({ getViewport }));
		getDocument.mockImplementation(() => answer(Promise.resolve({ numPages: 3, getPage })));
		const { size } = await open(file());
		expect(await size(2)).toEqual({ width: 2479, height: 3508 });
		expect(getPage).toHaveBeenCalledWith(2);
	});

	it('gives the text of a page where it stands in the picture of it', async () => {
		const item = { str: 'Elskade Syster samt Svåger', width: 144, height: 12, fontName: 'f' };
		const items = [{ type: 'beginMarkedContent' }, { ...item, transform: [12, 0, 0, 12, 72, 770] }];
		const page = {
			getViewport: ({ scale }: { scale: number }) => ({
				width: 595 * scale,
				height: 842 * scale,
				transform: [scale, 0, 0, -scale, 0, 842 * scale],
			}),
			streamTextContent: () =>
				new ReadableStream({
					start(stream) {
						stream.enqueue({ items, styles: { f: { ascent: 0.75, descent: -0.25 } } });
						stream.close();
					},
				}),
		};
		const getPage = async () => page;
		getDocument.mockImplementation(() => answer(Promise.resolve({ numPages: 1, getPage })));
		const text = await (await open(file())).text!(1);
		expect(text?.lines.map((line) => line.text)).toEqual(['Elskade Syster samt Svåger']);
		// An inch from the left, and an inch from the top to the baseline: 300 dots each.
		expect(text?.lines[0].bbox).toMatchObject({ x: 300, w: 600, h: 50 });
		expect(text?.lines[0].bbox.y).toBeCloseTo(300 - 0.75 * 50);
	});

	it('is drawn by the window in WebKit, where a scan is lost on its way to a worker', async () => {
		await open(file());
		expect(asked(0)).not.toHaveProperty('isOffscreenCanvasSupported');
		vi.stubGlobal('navigator', { vendor: 'Apple Computer, Inc.' });
		vi.resetModules();
		await (await import('./pdf.ts')).open(file());
		expect(asked(1)).toHaveProperty('isOffscreenCanvasSupported', false);
	});

	it('is closed when it is asked for no more', async () => {
		(await open(file())).close!();
		expect(destroy).toHaveBeenCalledOnce();
	});

	it.each([
		['locked', 'PasswordException'],
		['broken', 'InvalidPDFException'],
	] as const)('that is %s says so, and is closed', async (why, name) => {
		const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
		const Failure = pdfjs[name] as unknown as typeof Error;
		getDocument.mockImplementation(() => answer(Promise.reject(new Failure())));
		await expect(open(file())).rejects.toMatchObject({ why, file: 'brev.pdf' });
		expect(destroy).toHaveBeenCalledOnce();
	});

	it('that is not there any more keeps nobody waiting', async () => {
		const moved = file();
		vi.spyOn(moved, 'slice').mockReturnValue({
			arrayBuffer: () => Promise.reject(new Error('It was moved')),
		} as unknown as Blob);
		getDocument.mockImplementation(() => answer(never()));
		const opening = open(moved);
		asked().range.requestDataRange(0, 5);
		await expect(opening).rejects.toMatchObject({
			why: 'gone',
			file: 'brev.pdf',
			cause: { message: 'It was moved' },
		});
	});

	it('that waits for a worker that never comes is told so, and the next one gets another', async () => {
		getDocument.mockImplementation(() => answer(never()));
		const opening = [open(file('a.pdf')), open(file('b.pdf'))];
		readers[0].onerror!({ message: 'no network' });
		await expect(opening[0]).rejects.toMatchObject({ why: 'unreachable', file: 'a.pdf' });
		await expect(opening[1]).rejects.toMatchObject({ why: 'unreachable', file: 'b.pdf' });
		expect(readers[0].isOff).toBe(true);
		getDocument.mockImplementation(() => answer(Promise.resolve({ numPages: 1 })));
		expect((await open(file())).count).toBe(1);
		expect(readers).toHaveLength(2);
		// What the first one says now is no word on the second.
		readers[0].onerror!({ message: 'no network' });
		await open(file());
		expect(readers).toHaveLength(2);
	});

	it('that was open when the worker broke down does not keep its pages waiting', async () => {
		getDocument.mockImplementation(() => answer(Promise.resolve({ numPages: 1, getPage: never })));
		const { draw } = await open(file());
		const drawing = draw(1, { height: 440, quality: 0.8 });
		readers[0].onerror!({ message: 'out of memory' });
		await expect(drawing).rejects.toMatchObject({ why: 'unreachable' });
	});
});
