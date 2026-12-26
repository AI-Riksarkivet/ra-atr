/** The pictures of the pages that were read, wherever they are to be had, and the pages as they lie on them. */
import {
	exportPages,
	type ExportedFile,
	type FormatId,
	type LineWord,
	type Page,
	type Point,
	type Rect,
} from '@ra-atr/document';
import { boxed, grayOf, placeable, placeInTurn } from '@ra-atr/reading';
import { SvelteMap } from 'svelte/reactivity';
import { pagesOf } from '../src/reading.ts';
import { PIECE, pieceSchema, type Reading } from '../src/wire.ts';
import { bytesIn, cut, fetched } from './pictures.ts';
import { dataIn, type Picture, type Tools } from './session.svelte.ts';

interface Held {
	/** '' while it is fetched. */
	address: string;
	/** How large it is, against the one that was read. */
	by: number;
	hasFailed: boolean;
	/** The words of the page's lines where they stand on it, by the line's id; none until they are laid on its ink. */
	words: ReadonlyMap<number, LineWord[]>;
	/** Whether they are, as far as that goes. */
	isPlaced: boolean;
}

const FETCHING: Held = {
	address: '',
	by: 1,
	hasFailed: false,
	words: new Map(),
	isPlaced: false,
};

/** What a model looks at closely enough: a larger picture of a part of the page would only take longer. */
const LONGEST_CUT = 1500;

/** Until the browser has shown what it was given; in a window that nobody sees it would be long in coming. */
const idle = (): Promise<unknown> =>
	new Promise((resolve) => {
		if ('requestIdleCallback' in globalThis) requestIdleCallback(resolve, { timeout: 200 });
		else setTimeout(resolve);
	});

/** The page with its places on a picture that is `by` times as large. */
export function resized(page: Page, by: number): Page {
	if (by === 1) return page;
	const rect = ({ x, y, w, h }: Rect): Rect => ({ x: x * by, y: y * by, w: w * by, h: h * by });
	const point = ({ x, y }: Point): Point => ({ x: x * by, y: y * by });
	const word = ({ bbox, looked, ...rest }: LineWord): LineWord => ({
		...rest,
		bbox: rect(bbox),
		...(looked && {
			looked: {
				spot: [looked.spot[0] * by, looked.spot[1] * by],
				// Each third number is a share.
				at: looked.at.map((value, i) => (i % 3 === 2 ? value : value * by)),
			},
		}),
	});
	const { imageSize: size } = page;
	return {
		...page,
		imageSize: size && { width: size.width * by, height: size.height * by },
		groups: page.groups.map((group) => ({ ...group, rect: group.rect && rect(group.rect) })),
		lines: page.lines.map((line) => {
			const { polygon } = line.bbox;
			const bbox = { ...line.bbox, ...rect(line.bbox) };
			return {
				...line,
				bbox: polygon ? { ...bbox, polygon: polygon.map(point) } : bbox,
				...(line.words && { words: line.words.map(word) }),
			};
		}),
	};
}

export class PagePictures {
	#reading: Reading;
	/** The picture that the person handed in: nobody else has it. */
	#own: Picture | undefined;
	#tools: Pick<Tools, 'call'>;
	#held = new SvelteMap<number, Held>();
	#loads = new Map<number, Promise<void>>();
	#gone = new AbortController();
	/** The pages as they were read, and as files hold them. */
	readonly pages: readonly Page[];

	constructor(reading: Reading, own: Picture | undefined, tools: Pick<Tools, 'call'>) {
		this.#reading = reading;
		this.#own = own;
		this.#tools = tools;
		this.pages = pagesOf(reading);
	}

	#at(i: number): Held {
		return this.#held.get(i) ?? FETCHING;
	}

	/** '' while it is fetched. */
	address(i: number): string {
		return this.#at(i).address;
	}

	hasFailed(i: number): boolean {
		return this.#at(i).hasFailed;
	}

	/** Whether no more is going to be known of where its words stand. */
	isPlaced(i: number): boolean {
		return this.#at(i).isPlaced;
	}

	/** The page as it lies on its picture. */
	page(i: number): Page {
		const { by, words } = this.#at(i);
		const page = resized(this.pages[i]!, by);
		if (words.size === 0) return page;
		return {
			...page,
			lines: page.lines.map((line) => {
				const placed = words.get(line.id);
				return placed ? { ...line, words: placed, placed: true } : line;
			}),
		};
	}

	/** A part of the page's picture, as it is told to a model; null while there is none. */
	async part(i: number, rect: Rect): Promise<{ mimeType: string; data: string } | null> {
		const { address } = this.#at(i);
		return address ? dataIn(await cut({ address }, { rect, turn: 0 }, LONGEST_CUT)) : null;
	}

	/** Fetches the picture, unless it is here or on its way. One that failed is tried again when it is asked for again. */
	load(i: number): Promise<void> {
		// It looks at nothing that changes with it: whoever calls it in an effect would do so without end.
		const load = this.#loads.get(i) ?? this.#load(i);
		this.#loads.set(i, load);
		return load;
	}

	async #load(i: number): Promise<void> {
		this.#held.set(i, FETCHING);
		try {
			this.#held.set(i, { ...FETCHING, ...(await this.#find(i)) });
		} catch (error) {
			if (this.#gone.signal.aborted) return;
			console.warn(error);
			this.#loads.delete(i);
			this.#held.set(i, { ...FETCHING, hasFailed: true });
			return;
		}
		// The page is there to be read without it.
		await this.#place(i).catch((error) => {
			if (!this.#gone.signal.aborted) console.warn(error);
		});
		this.#held.set(i, { ...this.#at(i), isPlaced: true });
	}

	/**
	 * Lays the page's words on its ink. That takes a third of a second, and two for a full ledger, and a chat does not let
	 * the app start a worker: so the window draws in between.
	 */
	async #place(i: number): Promise<void> {
		const lines = placeable(this.page(i));
		if (lines.length === 0) return;
		const pause = async () => {
			await idle();
			this.#gone.signal.throwIfAborted();
		};
		await pause();
		const held = this.#at(i);
		const gray = await grayOf(new Blob([bytesIn(held.address)]));
		await pause();
		const places = await placeInTurn(
			gray,
			lines.map(({ known }) => known),
			pause,
		);
		const words = new Map(lines.map(({ line }, k) => [line.id, boxed(line, places[k]!)]));
		this.#held.set(i, { ...held, words });
	}

	/** All pages in one file. Those of a PDF lie on their pictures. */
	async file(format: FormatId, name: string): Promise<ExportedFile> {
		if (format !== 'pdf') return exportPages(this.pages, { format, name, joined: true });
		await Promise.all(this.pages.map((_, i) => this.load(i)));
		const pages = this.pages.map((_, i) => this.page(i));
		return exportPages(pages, {
			format,
			name,
			// Every picture that comes here is a JPEG.
			image: async (page) => {
				const address = this.address(pages.indexOf(page));
				return address ? { jpeg: bytesIn(address), ...page.imageSize! } : null;
			},
		});
	}

	async #find(i: number): Promise<Pick<Held, 'address'> & { by?: number }> {
		const { signal } = this.#gone;
		const { part, picture } = this.#reading.pages[i]!;
		if (this.#own) return { address: part ? await cut(this.#own, part) : this.#own.address };
		if (picture) {
			try {
				return { address: await fetched(picture, signal) };
			} catch (error) {
				// The chat may not let the app ask anybody but the server.
				console.warn(error);
			}
		}
		return this.#fromServer(i);
	}

	/** In pieces: a chat hands on only so much at once. */
	async #fromServer(i: number): Promise<{ address: string; by: number }> {
		const { scan, pages } = this.#reading;
		const { part, width } = pages[i]!;
		let written = '';
		for (let offset: number | undefined = 0; ;) {
			const args = { source: scan.name, part, offset };
			const answer = await this.#tools.call('page_picture', args, this.#gone.signal);
			if (answer.isError) throw new Error(JSON.stringify(answer.content));
			const piece = pieceSchema.parse(answer._meta?.[PIECE]);
			written += piece.data;
			offset = piece.next;
			if (offset === undefined)
				return {
					address: `data:${piece.mimeType};base64,${written}`,
					by: piece.width / width,
				};
		}
	}

	/** Nobody looks any more. */
	close(): void {
		this.#gone.abort();
	}
}
