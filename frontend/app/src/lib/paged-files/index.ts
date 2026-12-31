/**
 * Files that hold pages, a PDF or a TIFF. No browser shows them as it shows a picture: a page of one is drawn when it is
 * asked for, and what draws it is fetched with the first of its kind.
 */
import type { Size, Transcription } from '@ra-atr/document';
import { asBlob, DamagedError, type AnyBlob, type AnyFile } from '#lib/disk-file.ts';
import { jpegSize } from '#lib/library/jpeg-size.ts';
import { sizeAtStart, sizeOf, smaller } from '#lib/library/pictures.ts';
import { PagesError } from './error.ts';

export { PagesError };

/** How a page is to be drawn: at most so high, and as a JPEG of that quality. */
export interface Wanted {
	height: number;
	quality: number;
}

export interface Drawn {
	picture: Blob;
	/** The size of the whole page, which a small picture of it does not say. */
	full: Size;
}

/** A file whose pages can be drawn. */
export interface Pages {
	count: number;
	/** The page with that number, from 1. */
	draw: (page: number, wanted: Wanted) => Promise<Drawn>;
	/** How large it is drawn as a whole, without drawing it. */
	size: (page: number) => Promise<Size>;
	/** The text that the page holds beside its picture, in a file of a kind that can; null for none that says anything. */
	text?: (page: number) => Promise<Transcription | null>;
	close?: () => void;
}

type Kind = 'pdf' | 'tiff';

const OPENERS: Readonly<Record<Kind, () => Promise<{ open: (file: AnyBlob) => Promise<Pages> }>>> =
	{
		pdf: () => import('./pdf.ts'),
		tiff: () => import('./tiff.ts'),
	};

/** What is read of the file; it may have been moved since it was opened, or its disk is not there any more. */
const readOf = <T>(file: AnyBlob, reading: Promise<T>): Promise<T> =>
	reading.catch((cause: unknown) => {
		throw new PagesError(cause instanceof DamagedError ? 'broken' : 'gone', file, { cause });
	});

const startOf = (file: AnyBlob, bytes: number): Promise<ArrayBuffer> =>
	readOf(file, file.slice(0, bytes).arrayBuffer());

const kindOf = async (file: AnyBlob): Promise<Kind | null> => kindBy(await startOf(file, 5), file);

/** What it is, null for a picture. Its first bytes say so: its type goes by its name, which may be wrong. */
function kindBy(start: ArrayBuffer, { type }: AnyBlob): Kind | null {
	const word = new TextDecoder().decode(start.slice(0, 5));
	if (/^(II[*+]\0|MM\0[*+])/.test(word)) return 'tiff';
	// Some PDFs have something else before these.
	return word === '%PDF-' || type === 'application/pdf' ? 'pdf' : null;
}

/** To be read from: what a JPEG leaves out of it, nobody misses. */
const WHOLE: Wanted = { height: Infinity, quality: 0.95 };

/** So many are held open, the last ones asked for: a volume may be made of hundreds. */
const HELD = 3;

interface Opened {
	pages: Promise<Pages>;
	/** How many are at work with it. */
	users: number;
	/** The page that was drawn last. A scan that is cut is asked for once for each half of it. */
	last?: { page: number; drawn: Promise<Drawn> };
}

const held = new Map<AnyBlob, Opened>();

/** Do something with the pages of the file, which stays open for whoever asks next. */
async function using<T>(
	file: AnyBlob,
	kind: Kind,
	work: (pages: Pages, opened: Opened) => T,
): Promise<Awaited<T>> {
	const opened: Opened = held.get(file) ?? { pages: open(file, kind), users: 0 };
	// The last to go.
	held.delete(file);
	held.set(file, opened);
	opened.users++;
	try {
		return await work(await opened.pages, opened);
	} catch (error) {
		// Whoever asks next has it opened anew: what draws it may have broken down.
		if (held.get(file) === opened) held.delete(file);
		throw error;
	} finally {
		opened.users--;
		closeSome();
		if (opened.users === 0 && held.get(file) !== opened) close(opened);
	}
}

async function open(file: AnyBlob, kind: Kind): Promise<Pages> {
	const opener = await OPENERS[kind]().catch((cause: unknown) => {
		throw new PagesError('unreachable', file, { cause });
	});
	return opener.open(file);
}

/** Nobody asks for pages of this file any more. */
export function letGo(file: AnyBlob | undefined): void {
	const opened = file && held.get(file);
	if (!opened) return;
	held.delete(file);
	if (opened.users === 0) close(opened);
}

function closeSome(): void {
	for (const [file, opened] of held) {
		if (held.size <= HELD) return;
		if (opened.users > 0) continue;
		held.delete(file);
		close(opened);
	}
}

const close = ({ pages }: Opened): void =>
	void pages.then(
		(its) => its.close?.(),
		() => {},
	);

/** What is known of a file without drawing anything of it. */
export interface Contents {
	/** One for a picture. */
	pages: number;
	/** How large its only page is, where that can be told at once. */
	size?: Size;
	/** Its pages can hold their text: it is a PDF. */
	mayHoldText?: true | undefined;
}

/** So much of a picture that is read at once mostly tells its size, too. */
const START = 2 ** 14;

/** What is in the file. Rejects with a `PagesError` where its pages cannot be had. */
export async function lookInto(file: AnyFile): Promise<Contents> {
	const start = await startOf(file, START);
	const kind = kindBy(start, file);
	const [pages, size] = kind
		? await using(file, kind, async ({ count, size }) => [
				count,
				count === 1 ? await size(1).catch(() => null) : null,
			])
		: [1, await readOf(file, jpegSize(file, start))];
	return { pages, ...(size && { size }), ...(kind === 'pdf' && { mayHoldText: true }) };
}

/** Whether there is something to see in the file. A picture is drawn for that, as a damaged one may begin well. */
export async function canBeShown(file: AnyFile): Promise<boolean> {
	return !!(await kindOf(file)) || !!(await sizeOf(await readOf(file, asBlob(file))));
}

/** The size of a page of the file in pixels, without drawing it; null for a file this browser cannot show. */
export async function sizeIn(file: AnyBlob, page: number): Promise<Size | null> {
	const kind = await kindOf(file);
	return kind ? using(file, kind, ({ size }) => size(page)) : sizeAtStart(file);
}

/** The text that a page of the file holds already; null where it has none. */
export async function ownTextIn(file: AnyBlob, page: number): Promise<Transcription | null> {
	const kind = await kindOf(file);
	return kind && using(file, kind, async ({ text }) => (await text?.(page)) ?? null);
}

/** A page of the file as a picture that a browser shows; the file itself where it is one. */
export async function pictureOf(file: AnyBlob, page: number): Promise<Blob> {
	const kind = await kindOf(file);
	if (!kind) return readOf(file, asBlob(file));
	const { picture } = await using(file, kind, ({ draw }, opened) => {
		if (opened.last?.page !== page) opened.last = { page, drawn: draw(page, WHOLE) };
		return opened.last.drawn;
	});
	return picture;
}

/** A small copy of the page, at most so high. It is there much sooner than the whole one. */
export async function smallOf(file: AnyBlob, page: number, height: number): Promise<Drawn> {
	const kind = await kindOf(file);
	return kind
		? using(file, kind, ({ draw }) => draw(page, { height, quality: 0.8 }))
		: smaller(await readOf(file, asBlob(file)), height, { by: 'height' });
}
