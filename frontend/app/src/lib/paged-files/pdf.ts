/** The pages of a PDF. pdf.js reads and draws them, in workers. */
import {
	getDocument,
	GlobalWorkerOptions,
	InvalidPDFException,
	PasswordException,
	PDFDataRangeTransport,
	PDFWorker,
	type PDFPageProxy,
} from 'pdfjs-dist/legacy/build/pdf.mjs';
import { readPdfText, type PdfPiece, type Size, type Transcription } from '@ra-atr/document';
import type { TextContent } from 'pdfjs-dist/types/src/display/api.js';
import type { AnyBlob } from '#lib/disk-file.ts';
import { overhear } from '#lib/log/note.ts';
import { PagesError } from './error.ts';
import type { Drawn, Pages, Wanted } from './index.ts';
import { scaleOf } from './pdf-scale.ts';

GlobalWorkerOptions.rendererSrc = `${__PDF_BASE__}pdf.renderer.min.mjs`;

/** What pdf.js fetches when a PDF asks for it (scripts/copy-runtimes.mjs). */
const RESOURCES = {
	wasmUrl: `${__PDF_BASE__}wasm/`,
	standardFontDataUrl: `${__PDF_BASE__}fonts/`,
	cMapUrl: `${__PDF_BASE__}cmaps/`,
	iccUrl: `${__PDF_BASE__}iccs/`,
};

/**
 * In WebKit the window itself draws, from plain pixels. pdf.js gives the pictures of a page to the worker that draws as
 * copies of bitmaps that another worker made, and there such a copy is empty (WebKitGTK 2.50.6): a scan came out white,
 * without an error.
 */
const WITHOUT_BITMAPS =
	navigator.vendor === 'Apple Computer, Inc.' ? { isOffscreenCanvasSupported: false } : {};

interface Reader {
	worker: PDFWorker;
	/** Rejects when it could not be fetched, or broke down. */
	gone: Promise<never>;
}

/** What reads every PDF: to start it takes far longer than to open one. */
let reader: Reader | null = null;

function startReader(): Reader {
	const port = overhear(new Worker(`${__PDF_BASE__}pdf.worker.min.mjs`, { type: 'module' }), 'PDF');
	const { promise: gone, reject } = Promise.withResolvers<never>();
	const started = { worker: PDFWorker.create({ port }), gone };
	port.onerror = ({ message }) => {
		port.terminate();
		// The next PDF gets another one.
		if (reader === started) reader = null;
		reject(new Error(message));
	};
	return started;
}

/** Gives the parts of the file that are asked for: a large one is never in memory as a whole. */
class PartsOf extends PDFDataRangeTransport {
	readonly #file: AnyBlob;
	readonly #onlost: (why: unknown) => void;

	/** `onlost`: it cannot be read any more, as when it was moved. pdf.js would wait for it for ever. */
	constructor(file: AnyBlob, onlost: (why: unknown) => void) {
		super(file.size, null);
		this.#file = file;
		this.#onlost = onlost;
	}

	override requestDataRange(from: number, to: number): void {
		this.#file
			.slice(from, to)
			.arrayBuffer()
			.then((part) => this.onDataRange(from, new Uint8Array(part)), this.#onlost);
	}
}

export async function open(file: AnyBlob): Promise<Pages> {
	const { worker, gone } = (reader ??= startReader());
	const { promise: lost, reject: onlost } = Promise.withResolvers<never>();
	gone.catch((cause: unknown) => onlost(new PagesError('unreachable', file, { cause })));
	// It is told to whoever waits.
	lost.catch(() => {});
	const loading = getDocument({
		worker,
		range: new PartsOf(file, (cause) => onlost(new PagesError('gone', file, { cause }))),
		disableAutoFetch: true,
		disableStream: true,
		...RESOURCES,
		...WITHOUT_BITMAPS,
	});
	const close = () => void loading.destroy();
	try {
		const pdf = await Promise.race([loading.promise, lost]);
		return {
			count: pdf.numPages,
			draw: (number, wanted) =>
				Promise.race([pdf.getPage(number).then((page) => drawn(page, wanted)), lost]),
			text: (number) => Promise.race([pdf.getPage(number).then(textOf), lost]),
			size: (number) => Promise.race([pdf.getPage(number).then(sizeOf), lost]),
			close,
		};
	} catch (cause) {
		close();
		if (cause instanceof PasswordException) throw new PagesError('locked', file, { cause });
		if (cause instanceof InvalidPDFException) throw new PagesError('broken', file, { cause });
		throw cause;
	}
}

function sizeOf(page: PDFPageProxy): Size {
	const points = page.getViewport({ scale: 1 });
	const scale = scaleOf(points);
	return { width: Math.round(points.width * scale), height: Math.round(points.height * scale) };
}

/** So many pieces of text are taken of a page, which is more than any newspaper has. */
const PIECES = 50_000;

type Matrix = readonly number[];
const times = ([a, b, c, d, e, f]: Matrix, [p, q, r, s, x, y]: Matrix): Matrix => [
	a * p + c * q,
	b * p + d * q,
	a * r + c * s,
	b * r + d * s,
	a * x + c * y + e,
	b * x + d * y + f,
];

/** The text that the page holds, where it stands in the page's picture. */
async function textOf(page: PDFPageProxy): Promise<Transcription | null> {
	const scale = scaleOf(page.getViewport({ scale: 1 }));
	const { transform } = page.getViewport({ scale });
	const reader = page.streamTextContent().getReader();
	const pieces: PdfPiece[] = [];
	while (pieces.length < PIECES) {
		const { value, done } = await reader.read();
		if (done) break;
		const { items, styles } = value as TextContent;
		for (const item of items) {
			// Else it is a mark of where something begins.
			if (!('str' in item)) continue;
			const [a, b, c, d, x, y] = times(transform, item.transform as number[]);
			const long = Math.hypot(a, b) || 1;
			const { ascent } = styles[item.fontName] ?? {};
			pieces.push({
				text: item.str,
				x,
				y,
				along: [a / long, b / long],
				width: item.width * scale,
				height: Math.hypot(c, d),
				// Some fonts say nothing of it, or what cannot be.
				ascent: ascent > 0.3 && ascent < 1 ? ascent : 0.8,
			});
		}
	}
	void reader.cancel(new Error('This is enough.')).catch(() => {});
	return readPdfText(pieces, sizeOf(page));
}

async function drawn(page: PDFPageProxy, { height, quality }: Wanted): Promise<Drawn> {
	const full = sizeOf(page);
	const scale = scaleOf(page.getViewport({ scale: 1 }));
	const viewport = page.getViewport({ scale: scale * Math.min(1, height / full.height) });
	const canvas = document.createElement('canvas');
	canvas.width = Math.max(1, Math.round(viewport.width));
	canvas.height = Math.max(1, Math.round(viewport.height));
	try {
		await page.render({ canvas, viewport }).promise;
	} finally {
		// Its pictures, which are most of what it takes.
		page.cleanup();
	}
	const { promise, resolve } = Promise.withResolvers<Blob | null>();
	canvas.toBlob(resolve, 'image/jpeg', quality);
	const picture = await promise;
	if (!picture) throw new Error('The browser has no room for a page of this size.');
	return { picture, full };
}
