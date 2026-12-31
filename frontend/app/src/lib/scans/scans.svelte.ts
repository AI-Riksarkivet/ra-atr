/**
 * Looks at the scans, and makes them into their pages without being asked: an opening into its two, a page that lies on
 * its side into one that stands upright. A scan stays as a person arranged it. One that has been read stays as it is
 * until it is read again, and the one that is open until it is read.
 */
import { SvelteSet } from 'svelte/reactivity';
import { partsOf, type Arrangement } from '@ra-atr/document';
import { arrangementFor, asOneSheet, type Automatic } from '@ra-atr/reading';
import { keep, recallJson } from '#lib/kept.ts';
import { opened } from '#lib/opened.ts';
import { edits } from '#lib/library/edits.svelte.ts';
import { library, type Volume } from '#lib/library/library.svelte.ts';
import { sizeOf } from '#lib/library/pictures.ts';
import type { ImageDocument, Size } from '#lib/types.ts';
import { pageFinder } from './page-finder.ts';
import { byScan, pageCalled } from './pages.ts';

const KEY = 'ra-atr-scans';

/** How long somebody who turns to a page waits for its scan to be looked at, in milliseconds. */
export const PATIENCE = 1000;
/** And who has asked for one side of it by its address: the whole opening is not what they came for. */
const SIDE_PATIENCE = 10_000;

/** Why a scan is looked at: nobody has asked for it yet, its page has come into view, or somebody waits for it. */
const ASKS = ['ahead', 'seen', 'awaited'] as const;
type Asked = (typeof ASKS)[number];

/** One that is still to be looked at. */
interface Look {
	/** The scan's first page. */
	page: ImageDocument;
	asked: Asked;
	/** Its picture is here, and only what that shows is still to be found out. */
	hasPicture: boolean;
	/** Whether there was a picture to look at. */
	looked: Promise<boolean>;
	done: (hadPicture: boolean) => void;
}

class Scans {
	#automatic = $state.raw<Automatic>({
		cut: true,
		turn: true,
		skip: true,
		...Object(recallJson(KEY)),
	});
	/** By the scan's first page; of each that was looked at in this visit, also where nothing was found out. */
	#looks = new WeakMap<ImageDocument, Look>();
	#waiting = new SvelteSet<Look>();
	#working = false;

	get automatic(): Automatic {
		return this.#automatic;
	}
	set automatic(automatic: Automatic) {
		this.#automatic = automatic;
		keep(KEY, JSON.stringify(automatic));
		for (const { pages } of library.volumes) for (const scan of byScan(pages)) this.#again(scan);
	}

	/** Something is done with scans without asking. */
	get isOn(): boolean {
		return Object.values(this.#automatic).some(Boolean);
	}

	/**
	 * What the page is where reading its volume leaves it out: a cover or a card, or a page with nothing on it, of which no
	 * person has made anything else. Null where it is read.
	 */
	leftOutAs(page: ImageDocument): 'cover' | 'empty' | null {
		if (!this.#automatic.skip || page.arrangedByHand) return null;
		// It is kept with the scan's first page.
		const beside = library.pagesBeside(page);
		const { kind, empty } = (beside[0] ?? page).finding ?? {};
		if (kind === 'card') return 'cover';
		if (!empty) return null;
		const isEmpty =
			beside.length === empty.length ? empty[beside.indexOf(page)] : empty.every(Boolean);
		return isEmpty ? 'empty' : null;
	}

	/** How many of the volume's scans are asked for and not looked at yet. */
	waitingIn({ id }: Volume): number {
		return [...this.#waiting].filter(({ page }) => page.volumeId === id).length;
	}

	/** Have a scan that was made into these pages unasked, and not read since, as it is wanted now. */
	#again(pages: readonly ImageDocument[]): void {
		const [first] = pages;
		if (!first.finding || !first.part || first.arrangedByHand || isOpen(first)) return;
		if (pages.some(({ groups }) => groups.length > 0)) return;
		const how = arrangementFor(first.finding, this.#automatic);
		const parts = partsOf(how, $state.snapshot(first.part.scan));
		const same =
			parts.length === pages.length && parts.every((part, i) => part.turn === pages[i].part?.turn);
		if (!same) edits.arrange(first, parts, false);
	}

	/**
	 * Find out what the page's scan shows, once: it is kept with its first page (`finding`). Says whether there was a
	 * picture to look at; without one it is looked at when it is asked for again.
	 */
	look(page: ImageDocument, asked: Asked = 'awaited'): Promise<boolean> {
		const [first] = library.pagesBeside(page);
		if (!first || first.finding) return Promise.resolve(true);
		const known = this.#looks.get(first);
		if (known) {
			if (ASKS.indexOf(asked) > ASKS.indexOf(known.asked)) known.asked = asked;
			// The last one that was asked for, now.
			if (this.#waiting.delete(known)) this.#waiting.add(known);
			return known.looked;
		}
		const { promise: looked, resolve: done } = Promise.withResolvers<boolean>();
		const look: Look = { page: first, asked, hasPicture: false, looked, done };
		this.#looks.set(first, look);
		this.#waiting.add(look);
		void this.#work();
		return looked;
	}

	/** The page has come into view somewhere: its scan is looked at, and made into its pages. */
	async see(page: ImageDocument, asked: Asked = 'seen'): Promise<void> {
		if (!this.isOn) return;
		await this.look(page, asked);
		await this.#arrange(page, () => !isOpen(page) && page.groups.length === 0);
	}

	/**
	 * The page is about to be shown, which its address calls `name`: its scan is made into its pages first, unless that
	 * takes too long, or it has been read as it is.
	 */
	async open(page: ImageDocument, name: string | null): Promise<void> {
		if (name?.endsWith('-right') && page.groups.length === 0)
			await this.settle(page, AbortSignal.timeout(SIDE_PATIENCE));
		else {
			const late = new Promise((resolve) => setTimeout(resolve, PATIENCE));
			await Promise.race([this.see(page, 'awaited'), late]);
		}
	}

	/** Do the same with all of the volume whose small pictures are here, once nothing else is asked for. */
	seeAhead({ pages }: Volume): void {
		for (const [first] of byScan(pages)) {
			const isLeft = first.finding ? this.#wishFor(first) : !this.#looks.has(first);
			if (first.thumbUrl && isLeft) void this.see(first, 'ahead');
		}
	}

	/**
	 * The whole of the page is about to be read: its scan is made into its pages now, unless that takes too long. False
	 * where this is to be done once more: its picture did not come, or not in time, to be looked at or measured.
	 */
	settle(page: ImageDocument, tooLong: AbortSignal): Promise<boolean> {
		if (!this.isOn || tooLong.aborted) return Promise.resolve(true);
		const { promise: over, resolve } = Promise.withResolvers<boolean>();
		const arranged = this.look(page).then(async (hadPicture) => {
			await this.#arrange(page, () => !tooLong.aborted);
			return hadPicture && !this.offered(page);
		});
		const [first = page] = library.pagesBeside(page);
		const look = this.#looks.get(first);
		const end = () => resolve(look?.hasPicture !== false && !this.offered(page));
		tooLong.addEventListener('abort', end, { once: true });
		return Promise.race([arranged, over]);
	}

	/**
	 * The page that somebody means by what they typed. For one side of a scan that is whole still, the scan is made into
	 * its pages, unless that takes too long.
	 */
	async pageCalled(
		typed: string,
		volume: Volume,
		tooLong: AbortSignal,
	): Promise<ImageDocument | undefined> {
		const found = pageCalled(typed, volume.pages);
		if (!found || found.part || /^\d+$/.test(typed.trim())) return found;
		await this.settle(found, tooLong);
		return pageCalled(typed, volume.pages);
	}

	/** What the page's scan would be made into, had it not been read or open already; null where that changes nothing. */
	offered(page: ImageDocument): Arrangement | null {
		const [first] = library.pagesBeside(page);
		return first ? this.#wishFor(first) : null;
	}

	/** The same, by the scan's first page. */
	#wishFor({ finding, part, arrangedByHand }: ImageDocument): Arrangement | null {
		if (!finding || part || arrangedByHand) return null;
		const how = arrangementFor(finding, this.#automatic);
		return how.as === 'whole' && how.turn === 0 ? null : how;
	}

	async #work(): Promise<void> {
		if (this.#working) return;
		this.#working = true;
		for (let look = this.#next(); look; look = this.#next()) {
			const { page } = look;
			// Its volume may have been closed.
			const picture = library.page(page.id) === page && (await library.smallPicture(page));
			look.hasPicture = !!picture;
			const finding = picture && (await pageFinder.find(picture));
			if (finding) {
				page.finding = isLetter(page) ? asOneSheet(finding) : finding;
				library.keepFound(page);
			}
			this.#waiting.delete(look);
			if (!picture) this.#looks.delete(page);
			look.done(!!picture);
		}
		this.#working = false;
	}

	/** Of those that were asked for the last one, which is in view still; of the others the first. */
	#next(): Look | undefined {
		const waiting = [...this.#waiting];
		const last = (wanted: Asked) => waiting.findLast(({ asked }) => asked === wanted);
		return last('awaited') ?? last('seen') ?? waiting[0];
	}

	/** Make the scan into the pages that were found on it, while it `may` be. */
	async #arrange(page: ImageDocument, may: () => boolean): Promise<void> {
		const [first] = library.pagesBeside(page);
		const how = this.offered(page);
		if (!how || !may()) return;
		const size = await trueSize(first);
		// A person may have arranged it meanwhile, or opened it.
		if (size && this.offered(page) && may()) edits.arrange(first, partsOf(how, size), false);
	}
}

/**
 * Whether its volume is one of Riksarkivet's register of medieval letters (SDHK): a sheet of parchment on a black ground,
 * with its seals. Of 61 of them the networks took one for a cover and three for openings.
 */
const isLetter = (page: ImageDocument): boolean =>
	!!library.volumeOf(page)?.origin?.address.startsWith('https://lbiiif.riksarkivet.se/sdhk!');

/** Whether a person has the page's scan before them. */
function isOpen(page: ImageDocument): boolean {
	const { page: open } = opened;
	return !!open?.imageUrl && open.volumeId === page.volumeId && open.pageNumber === page.pageNumber;
}

/**
 * The size of a scan that is one page still; null when its picture cannot be had. A person's file says it itself. A list
 * of the archive's can be wrong: then the small picture has another shape, and the whole one is measured.
 */
export async function trueSize(page: ImageDocument): Promise<Size | null> {
	if (library.volumeOf(page)?.kind === 'files')
		return $state.snapshot(page.imageSize) ?? library.sizeOfScan(page);
	const small = await library.smallPicture(page);
	const seen = small && (await sizeOf(small));
	// It was made into its pages meanwhile, and measured for that.
	if (page.part) return $state.snapshot(page.part.scan);
	const said = page.imageSize;
	if (said && seen) {
		const off = (said.width / said.height) * (seen.height / seen.width);
		if (Math.abs(off - 1) < 0.02) return $state.snapshot(said);
	}
	return (await library.picture(page)) ? $state.snapshot(page.imageSize!) : null;
}

export const scans = new Scans();
