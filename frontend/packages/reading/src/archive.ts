/** Volumes and page pictures of Riksarkivet's: its catalogue record (OAI-PMH) and its pictures (IIIF). */
import type { Part, Size } from '@ra-atr/document';

const OAI_PMH_BASE = 'https://oai-pmh.riksarkivet.se/OAI';
export const IIIF_BASE = 'https://lbiiif.riksarkivet.se';
const TEXT_BASE = 'https://sok.riksarkivet.se/dokument/alto';

export interface ArchiveVolume {
	/** The pictures' id, `R0001203`. */
	id: string;
	/** What the archive calls it, `SE/RA/310187/1`. */
	reference?: string;
	title: string;
	date?: string;
	/** One a picture, in their order; the size is the archive's own word for it. `hasText`: it has transcribed the page. */
	pages: { number: number; size?: Size; hasText?: true }[];
}

/** Why a volume cannot be opened. */
export type ArchiveProblem =
	/** The catalogue does not answer. Only it knows the reference codes; the pictures do without it. */
	| 'catalogue'
	/** The server with the pictures does not answer. */
	| 'pictures'
	/** The server with the texts does not answer. */
	| 'texts'
	/** The catalogue has no such reference code. */
	| 'unknown'
	/** It is neither a reference code nor anything else that names a volume. Nobody was asked. */
	| 'unclear'
	/** There are no pictures of the volume. */
	| 'none';

export class ArchiveError extends Error {
	readonly problem: ArchiveProblem;
	/** What was asked for: a reference code, or the pictures' id. */
	readonly asked: string;

	constructor(problem: ArchiveProblem, asked: string, options?: ErrorOptions) {
		super(`Riksarkivet says ${problem}: "${asked}"`, options);
		this.name = 'ArchiveError';
		this.problem = problem;
		this.asked = asked;
	}
}

/** How long to wait for an answer that normally takes less than a second. */
const PATIENCE = 12_000;
/** And for the beginning of a whole picture, which is made when it is asked for, or for more of it. */
const PICTURE_PATIENCE = 60_000;

/** Ask one of the archive's servers. Not getting an answer in time is a `problem` like any other failure to answer. */
async function ask(url: string, problem: ArchiveProblem, asked: string): Promise<Response> {
	const res = await fetch(url, { signal: AbortSignal.timeout(PATIENCE) }).catch(() => null);
	if (!res || res.status >= 500) throw new ArchiveError(problem, asked);
	return res;
}

/** What a person may have pasted: an id, `R0001203` or `00113203`, a page's id, or an address with one of them in it. */
const PICTURE_ID = /(?:^|[/!]|%21)([A-Z]\d{5,}|\d{8})(?:_(\d{5}))?(?=$|[/?#_])/i;
/** It begins with the country, `SE/`. The number of an archive in it is not a picture's. */
const REFERENCE_CODE = /^[A-Z]{2}\//i;

/** The pictures' id in `text`, and the page it points at; null when it holds none and must be a reference code. */
export function pictureIdIn(text: string): { id: string; page?: number } | null {
	const said = text.trim();
	const [, id, page] = (!REFERENCE_CODE.test(said) && PICTURE_ID.exec(said)) || [];
	return id ? { id: id.toUpperCase(), ...(page ? { page: Number(page) } : {}) } : null;
}

/** A link from a record to its pictures. The record is XML, which only a browser could take apart as such. */
const LINK = /<(?:\w+:)?dao\b[^>]*?\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
/** What stands there instead of a record that the catalogue does not have. */
const NO_RECORD = /<(?:\w+:)?error\b/;

/** The pictures' id of a volume, from its reference code. */
async function lookUp(reference: string): Promise<string> {
	const res = await ask(
		`${OAI_PMH_BASE}?verb=GetRecord&identifier=${encodeURIComponent(reference)}&metadataPrefix=oai_ape_ead`,
		'catalogue',
		reference,
	);
	const record = await res.text();
	if (!res.ok || NO_RECORD.test(record)) throw new ArchiveError('unknown', reference);
	for (const [, double, single] of record.matchAll(LINK)) {
		const found = pictureIdIn(double ?? single ?? '');
		if (found) return found.id;
	}
	throw new ArchiveError('none', reference);
}

type Words = Partial<Record<string, string[]>>;
const first = (words: Words | undefined): string | undefined =>
	words && Object.values(words).find((of) => of?.length)?.[0];

interface Manifest {
	label?: Words;
	metadata?: { label: Words; value: Words }[];
	items?: { id: string; width?: number; height?: number; seeAlso?: { id?: string }[] }[];
}

/** What a IIIF manifest says of a volume. */
export function volumeOf(id: string, manifest: Manifest): ArchiveVolume {
	const said = (name: string) =>
		first(manifest.metadata?.find(({ label }) => label.en?.[0] === name)?.value);
	const reference = said('Reference code');
	return {
		id,
		reference,
		title: said('Archive') ?? first(manifest.label) ?? reference ?? id,
		date: said('Date'),
		pages: (manifest.items ?? []).map(({ id: canvas, width, height, seeAlso }, i) => {
			// The picture's own number, which is not its place where a volume lacks one.
			const number = Number(/_(\d{5})\//.exec(canvas)?.[1] ?? i + 1);
			const text = pageTextUrl(id, number);
			return {
				number,
				size: width && height ? { width, height } : undefined,
				...(seeAlso?.some((other) => other.id === text) && { hasText: true as const }),
			};
		}),
	};
}

/**
 * The volume that `text` names, by its pictures' id, an address with it, or its reference code; and the page. Rejects
 * with an `ArchiveError` when there is none, or when the archive does not answer.
 */
export async function findVolume(text: string): Promise<{ volume: ArchiveVolume; page?: number }> {
	const named = pictureIdIn(text);
	const said = text.trim();
	if (!named && !REFERENCE_CODE.test(said)) throw new ArchiveError('unclear', said);
	const id = named?.id ?? (await lookUp(said));
	const res = await ask(`${IIIF_BASE}/arkis!${id}/manifest`, 'pictures', id);
	if (!res.ok) throw new ArchiveError('none', id);
	const volume = volumeOf(id, (await res.json()) as Manifest);
	if (volume.pages.length === 0) throw new ArchiveError('none', id);
	return { volume, page: named?.page };
}

/** What the archive calls a page's picture, and its text. */
const pageName = (volumeId: string, page: number): string =>
	`${volumeId}_${String(page).padStart(5, '0')}`;

/** Where the archive publishes the text of a page that it has transcribed, as ALTO. */
export const pageTextUrl = (volumeId: string, page: number): string =>
	`${TEXT_BASE}/${volumeId.slice(0, 4)}/${volumeId}/${pageName(volumeId, page)}.xml`;

/** That text; null when there is none after all. Rejects with an `ArchiveError` when the archive does not answer. */
export async function fetchPageText(
	volumeId: string,
	page: number,
): Promise<Uint8Array<ArrayBuffer> | null> {
	const res = await ask(pageTextUrl(volumeId, page), 'texts', volumeId);
	if (!res.ok) return null;
	return new Uint8Array(
		await res.arrayBuffer().catch((cause: unknown) => {
			throw new ArchiveError('texts', volumeId, { cause });
		}),
	);
}

/** `size` as IIIF writes it; `part`: that part of the picture alone, upright. */
function pictureUrl(volumeId: string, page: number, size: string, part?: Part): string {
	const { rect, turn = 0 } = part ?? {};
	const region = rect ? [rect.x, rect.y, rect.w, rect.h].join(',') : 'full';
	return `${IIIF_BASE}/arkis!${pageName(volumeId, page)}/${region}/${size}/${turn}/default.jpg`;
}

/** Where the archive publishes a page's picture. */
export const pageImageUrl = (volumeId: string, page: number, part?: Part): string =>
	pictureUrl(volumeId, page, 'max', part);

/** Where it publishes a small copy, `height` pixels high. */
export const pageThumbUrl = (volumeId: string, page: number, height: number): string =>
	pictureUrl(volumeId, page, `,${height}`);

const isPicture = ({ ok, headers }: Response): boolean =>
	ok && !!headers.get('content-type')?.startsWith('image/');

/** What a JPEG ends with is looked for in so many of its last bytes: some programs write a little behind it. */
const END_OF_JPEG = 2048;

/**
 * Whether a picture broke off on its way. A browser is to say so itself, but WebKit on Linux takes what has come for all
 * of it. The server says how long it is; where it does not, a JPEG says itself where it ends.
 */
async function isCutOff(picture: Blob, headers: Headers): Promise<boolean> {
	const length = Number(headers.get('content-length'));
	// Of one that is packed for the way, that is the length of the pack.
	if (length > 0 && !headers.has('content-encoding')) return picture.size < length;
	const [start, end] = await Promise.all(
		[picture.slice(0, 2), picture.slice(-END_OF_JPEG)].map(
			async (part) => new Uint8Array(await part.arrayBuffer()),
		),
	);
	if (start?.[0] !== 0xff || start[1] !== 0xd8) return false;
	return !end?.some((byte, i) => byte === 0xff && end[i + 1] === 0xd9);
}

/**
 * The picture at that address; null when there is none. Rejects when the server is silent, busy, or breaks off. One that
 * comes twice without its end has none, and is taken as it is.
 */
export async function fetchPicture(address: string): Promise<Blob | null> {
	const first = await fetchOnce(address);
	if (!first?.isCutOff) return first && first.picture;
	const again = await fetchOnce(address, { cache: 'reload' });
	if (again?.isCutOff && again.picture.size !== first.picture.size)
		throw new Error('The picture broke off.');
	return again && again.picture;
}

async function fetchOnce(
	address: string,
	how: RequestInit = {},
): Promise<{ picture: Blob; isCutOff: boolean } | null> {
	const silent = new AbortController();
	let timer: ReturnType<typeof setTimeout> | undefined;
	const listen = (): void => {
		clearTimeout(timer);
		timer = setTimeout(() => silent.abort(), PICTURE_PATIENCE);
	};
	try {
		listen();
		const res = await fetch(address, { ...how, signal: silent.signal });
		if (res.status === 429 || res.status >= 500) throw new Error(`HTTP ${res.status}`);
		if (!isPicture(res)) return null;
		// Over a slow line it may take minutes, but not without a word.
		const pieces: Uint8Array<ArrayBuffer>[] = [];
		const body = res.body!.getReader();
		for (let read = await body.read(); !read.done; read = await body.read()) {
			listen();
			pieces.push(read.value);
		}
		const picture = new Blob(pieces, { type: res.headers.get('content-type')! });
		return { picture, isCutOff: await isCutOff(picture, res.headers) };
	} finally {
		clearTimeout(timer);
	}
}

/**
 * A page's picture, or a part of it; null when the archive has none there. Rejects with an `ArchiveError` when it does
 * not answer, has too much to do, or breaks off.
 */
export const fetchPageImage = (volumeId: string, page: number, part?: Part): Promise<Blob | null> =>
	fetchPicture(pageImageUrl(volumeId, page, part)).catch((cause: unknown) => {
		throw new ArchiveError('pictures', volumeId, { cause });
	});

/** Whether the archive gives the picture of any of these pages now. No more than its beginning is fetched. */
export async function givesPictures(volumeId: string, pages: readonly number[]): Promise<boolean> {
	for (const page of pages) {
		const res = await fetch(pageImageUrl(volumeId, page), {
			// What the browser has kept says nothing of the archive.
			cache: 'no-store',
			signal: AbortSignal.timeout(PATIENCE),
		}).catch(() => null);
		void res?.body?.cancel().catch(() => {});
		if (res && isPicture(res)) return true;
	}
	return false;
}
