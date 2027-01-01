/**
 * Which pictures of a volume are like one of them. A model makes a row of numbers of each, once: they are kept with the
 * volume's text in this browser. It looks only when a person asks.
 */
import { likeness } from '@ra-atr/reading';
import { pictureServer } from '#lib/engine/picture-server.svelte.ts';
import { library } from '#lib/library/library.svelte.ts';
import { note, overhear } from '#lib/log/note.ts';
import type { ImageDocument } from '#lib/types.ts';
import type { Row } from '../../worker-picture-meaning.ts';
import { inWorker, PictureLook, type Cut, type Looking } from './picture-look.svelte.ts';
import { servedLooker } from './served-looker.ts';
import { keyOf, type VolumePicture } from './volume-pictures.ts';

const startWorker = (): Worker =>
	overhear(
		new Worker(new URL('../../worker-picture-meaning.ts', import.meta.url), { type: 'module' }),
		'picture meaning',
	);

/** What a person brings: words, or a picture of their own. */
export type Brought = string | File;
type Asked = VolumePicture | Brought;
/** What is to be looked at for it. */
interface Request {
	asked: Asked;
	pictures: readonly VolumePicture[];
	cut: Cut;
}
const isBrought = (asked: Asked): asked is Brought =>
	typeof asked === 'string' || asked instanceof File;

/** What is brought has its row beside those of the volume's pictures, for this visit. */
function rowKey(asked: Asked): string {
	if (typeof asked === 'string') return `words ${asked}`;
	if (asked instanceof File) return `file ${asked.name} ${asked.size} ${asked.lastModified}`;
	return keyOf(asked);
}

export class PictureLikeness {
	readonly #look = new PictureLook<Row>();
	readonly #start: () => Worker;
	readonly #rows = new Map<string, Row>();
	/** Who made those rows. One in the browser sees less of a picture, and the rows are not quite the same. */
	#by: 'pictures' | 'served pictures' = 'pictures';
	#asked = $state.raw<Asked | null>(null);
	/** How like the one that was asked for each is; null before that is known. */
	#like = $state.raw<ReadonlyMap<string, number> | null>(null);
	/** The pictures that were put in order. */
	#among: ReadonlySet<string> = new Set();
	#request: Request | null = null;
	#isBusy = false;
	#isStopped = false;
	/** The scan of the one that was asked for could not be had. */
	#isUnseen = $state(false);

	constructor(start = startWorker) {
		this.#start = start;
	}

	get looking(): Looking | null {
		return this.#look.looking;
	}
	get failed(): boolean {
		return this.#look.failed;
	}
	get isUnseen(): boolean {
		return this.#isUnseen;
	}
	/** Not yet while it finds out what it has seen before. */
	get hasNews(): boolean {
		return this.isSorted || this.looking !== null || this.failed || this.isUnseen;
	}
	/** They are in the order of their likeness now. */
	get isSorted(): boolean {
		return this.#like !== null;
	}

	/** What was brought to sort these by; null where it was one of them, or other pictures. */
	broughtTo(pictures: readonly VolumePicture[]): Brought | null {
		const asked = this.#asked;
		const isHere = asked !== null && pictures.some(({ id }) => this.#among.has(id));
		return isHere && isBrought(asked) ? asked : null;
	}

	/** The one that was asked for, if it is one of these: what it shows may have been said anew since. */
	askedAmong(pictures: readonly VolumePicture[]): VolumePicture | undefined {
		const asked = this.#asked;
		const id = asked === null || isBrought(asked) ? undefined : asked.id;
		return id === undefined ? undefined : pictures.find((picture) => picture.id === id);
	}

	/** The one that was asked for first, then those most like it, and last those that have not been looked at. */
	sorted(pictures: readonly VolumePicture[]): readonly VolumePicture[] {
		const like = this.#like;
		const first = this.askedAmong(pictures);
		if (!like || !(first || this.broughtTo(pictures) !== null)) return pictures;
		const at = (picture: VolumePicture): number =>
			picture === first ? 2 : (like.get(keyOf(picture)) ?? -2);
		return pictures.toSorted((a, b) => at(b) - at(a));
	}

	stop(): void {
		this.#isStopped = true;
		this.#look.stop();
	}

	/** In the order of their pages again. */
	clear(): void {
		this.#asked = null;
		this.#like = null;
		this.#isUnseen = false;
		this.#look.forgive();
		this.stop();
	}

	/** While it looks, the one that is asked for takes the place of the one before. */
	async find(asked: Asked, pictures: readonly VolumePicture[], cut: Cut): Promise<void> {
		const isBusy = this.#isBusy;
		this.#asked = asked;
		this.#among = new Set(pictures.map(({ id }) => id));
		this.#request = { asked, pictures, cut };
		this.#isUnseen = false;
		this.#isStopped = false;
		if (isBusy) return;
		this.#isBusy = true;
		let request;
		try {
			do {
				request = this.#request;
				// oxlint-disable-next-line no-await-in-loop -- what was asked meanwhile comes after it
				await this.#see(request);
			} while (this.#request !== request && !this.#isStopped && !this.failed);
		} finally {
			this.#isBusy = false;
		}
		this.#sort(this.#request.pictures);
	}

	#sort(pictures: readonly VolumePicture[]): void {
		const asked = this.#asked;
		if (!asked) return;
		const own = this.#rows.get(rowKey(asked));
		if (!own && this.#isStopped) return this.clear();
		this.#isUnseen = !own && !this.failed;
		if (!own) return;
		this.#like = new Map(
			pictures.flatMap((picture) => {
				const row = this.#rows.get(keyOf(picture));
				return row ? [[keyOf(picture), likeness(own, row)] as const] : [];
			}),
		);
	}

	async #see({ asked, pictures, cut }: Request): Promise<void> {
		const { server } = pictureServer;
		const by = server ? 'served pictures' : 'pictures';
		if (by !== this.#by) this.#rows.clear();
		this.#by = by;
		const isMissing = (picture: VolumePicture): boolean => !this.#rows.has(keyOf(picture));
		const pages = new Set(pictures.filter(isMissing).map(({ page }) => page));
		const kept = await Promise.all([...pages].map((page) => library.meaningOf(page, by)));
		for (const { text, row } of kept.flat()) this.#rows.set(text, row);
		// A stop leaves something to see: the one that was asked for is looked at first.
		const inOrder = isBrought(asked)
			? pictures
			: [asked, ...pictures.filter(({ id }) => id !== asked.id)];
		const missing = inOrder.filter(isMissing);
		const brought = isBrought(asked) && !this.#rows.has(rowKey(asked)) ? asked : null;
		if ((missing.length === 0 && brought === null) || !this.#asked) return;
		const began = performance.now();
		const looker = server ? servedLooker(server) : inWorker<Row>(this.#start);
		const places = await this.#look.at(
			looker,
			missing,
			cut,
			(picture, row) => {
				this.#rows.set(keyOf(picture), row);
				this.#keep(picture.page, pictures);
			},
			brought === null
				? undefined
				: {
						ask:
							typeof brought === 'string'
								? { words: brought, isAlone: missing.length === 0 }
								: { picture: brought },
						said: (row) => void this.#rows.set(rowKey(brought), row),
					},
		);
		note('info', 'picture.like', 'A model looked at how like pictures are', {
			facts: { places },
			took: performance.now() - began,
		});
	}

	/** All of a page's together, as they are now: nothing stays of a picture that is gone. */
	#keep(page: ImageDocument, pictures: readonly VolumePicture[]): void {
		const own = pictures.filter((picture) => picture.page === page).map(keyOf);
		const rows = own.flatMap((text) => {
			const row = this.#rows.get(text);
			return row ? [{ text, row }] : [];
		});
		library.keepMeaning(page, rows, this.#by);
	}
}

export const pictureLikeness = new PictureLikeness();
