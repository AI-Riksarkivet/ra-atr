/**
 * The reading of pages. What the person asks for waits in one queue, of which the engine takes as many pages or regions
 * at once as it can read (`engine.atOnce`); those that come next are made ready meanwhile. What is read is written on the
 * page while it comes, in the same shape whichever engine reads.
 */
import { SvelteSet } from 'svelte/reactivity';
import {
	isOnPart,
	isSamePart,
	isWorkedOn,
	isTable,
	lostWords,
	marginNotes,
	pageRect,
	readingOrder,
	scanRect,
	withNotesInPlace,
	type Looked,
	type Part,
} from '@ra-atr/document';
import { readWords, type FoundLine, type ProtocolReader } from '@ra-atr/reading';
import { amountOf } from '#lib/amounts.ts';
import { hasOwnName } from '#lib/block-names.ts';
import { windowStays } from '#lib/closing.ts';
import { t } from '#lib/i18n.svelte.ts';
import { freezeLists, putBack, type Content } from '#lib/library/content.ts';
import { edits } from '#lib/library/edits.svelte.ts';
import { ownWords } from '#lib/library/own-words.svelte.ts';
import { ownWordsOn } from '#lib/workspace/own-words-on.ts';
import { library, type Volume } from '#lib/library/library.svelte.ts';
import { OfPages } from '#lib/library/of-pages.svelte.ts';
import { frozen } from '#lib/library/plain.ts';
import { note } from '#lib/log/note.ts';
import {
	readOf,
	addGroup,
	clearFailedReads,
	readerName,
	removeGroups,
	rereadPlan,
	setNotesApart,
} from '#lib/reader-document.ts';
import { scans } from '#lib/scans/scans.svelte.ts';
import type {
	BBox,
	ImageDocument,
	Line,
	LineGroup,
	PageRead,
	Rect,
	TextVersion,
} from '#lib/types.ts';
import { Absence } from './absence.svelte.ts';
import { engine } from './engine.svelte.ts';
import { failureOf, type Failure } from './failure.ts';
import { isLeft, isLeftOut, outcomeOf, type Outcome } from './outcome.svelte.ts';
import { notePace } from './pace.ts';
import { failedRead, failureOn, guessesOf, isBare, standingOf } from './page-status.ts';
import { givingWay, makeRoom } from './regions.ts';
import { watchScreen } from './standstill.ts';
import { leftInWords, timeLeft } from './time-left.ts';

type Lost = ReturnType<typeof lostWords>;
const textsOf = (lines: readonly Line[]): string[] => lines.map(({ text }) => text);

/**
 * What the page reader only guessed is no text: it is left out, and an empty page stays empty. How many lines that was.
 * `from`: the first line that is new. What a person has worked on meanwhile stays, and so does what stands in a frame
 * that they have drawn, which is read by itself: they say that there is something.
 */
function dropGuesses(page: ImageDocument, from: number): number {
	const inFrames = new Set(
		page.groups.flatMap((group) => (readOf(page, group)?.whole === false ? group.lineIds : [])),
	);
	const came = page.lines.filter(
		(line) => line.id >= from && !inFrames.has(line.id) && !isWorkedOn(line),
	);
	const guesses = new Set(guessesOf(came).map(({ id }) => id));
	if (guesses.size === 0) return 0;
	for (const group of page.groups) group.lineIds = group.lineIds.filter((id) => !guesses.has(id));
	page.lines = page.lines.filter(({ id }) => !guesses.has(id));
	removeGroups(
		page,
		page.groups.filter(({ lineIds }) => lineIds.length === 0).map(({ id }) => id),
	);
	page.nothingFound = page.groups.length === 0 || undefined;
	return guesses.size;
}

export type PageStatus = Outcome | 'waiting' | 'reading';

interface Wish {
	page: ImageDocument;
	/** The volume that it was asked for in: one that is opened again is another one. */
	volume: Volume | undefined;
	/** The part of its scan that the page was then, which `rect` is in. */
	part: Part | undefined;
	/** So many of the lines that it takes the place of had been corrected or checked then: the person knows of those. */
	corrected: number;
	/** The whole scan is asked for, which may be cut into two pages before its turn comes. */
	scan?: boolean;
	/** It is asked for with the rest of its volume, of which covers and cards are left out. */
	unlessCover?: boolean;
	/** A region of it; else the page: what was read on it before is read again, or the whole of it. */
	rect?: Rect;
	/** The line of it that `rect` is the box of. */
	line?: number;
	/** The person says that the region is a table. */
	asTable?: boolean;
	/** The whole of it is asked for, whatever regions of it were read before. */
	whole?: boolean;
	/** A read that was too large for the graphics card, asked for again at the size that fits. */
	tooLarge?: PageRead;
	/** What becomes of it: one and the same object in all that is made of the wish. */
	readonly course: Course;
}

interface Course {
	/** Ends whatever is done for it. */
	readonly stop: AbortController;
	/** When it was begun. */
	began: number;
	/** Its scan has been looked at, once this is settled. */
	settled?: Promise<void>;
}

const isSame = (one: Wish) => (other: Wish) => one.course === other.course;

/** A page that is still to be read. `picked`: also if it is a cover, or has been read before. */
export interface Owed {
	page: ImageDocument;
	picked: boolean;
}

/** Why a page that had text already has it still, after it was to be read again. */
export interface Setback {
	/** `nothing`: no text was found this time; `corrected`: the person has worked on it since it was asked for. */
	why: 'stopped' | 'failed' | 'nothing' | 'corrected';
	failure?: Failure;
	/** The read that was too large for the graphics card, and can be done smaller. */
	tooLarge?: PageRead;
}

/**
 * How long a page waits for its scan to be looked at, in milliseconds. The networks that do so may be on their way to
 * this computer still, over a slow line.
 */
const PATIENCE = 20_000;

/** The time that is left is worked out this often while a page is read, in milliseconds. */
const TICK = 5000;

/** What a reading came to, for a note. */
const SAID = {
	read: 'was read',
	nothing: 'was read, and has no text',
	incomplete: 'was read only in part',
	stopped: 'was given up',
	failed: 'could not be read',
};
const TROUBLED: ReadonlySet<string> = new Set([
	'incomplete',
	'failed',
] satisfies (keyof typeof SAID)[]);

/** Pages in a row that an engine may break down over before the reading is given up: one may be more than it can do. */
const BREAKDOWNS = 2;

class Reading {
	#waiting = $state.raw<readonly Wish[]>([]);
	/** What is being read, never two of one page. */
	#now = $state.raw<readonly Wish[]>([]);
	/** So many work at the queue, each at one page at a time. */
	#lanes = $state(0);
	/** The pages that were read since the queue was last empty, the last one last. */
	#done = $state.raw<readonly ImageDocument[]>([]);
	/** The pages whose turn it is, and whose scan is still looked at. */
	readonly #settling = new SvelteSet<ImageDocument>();
	/** What each scan has taken in the run under way, in milliseconds, by its id: both its pages together. */
	#took = $state.raw<ReadonlyMap<string, number>>(new Map());
	/** The engine that took it. */
	#readBy = '';
	/** What has gone into the first of those that are read now. */
	#spent = $state(0);
	#clock: ReturnType<typeof setInterval> | undefined;
	/** What waits, as it would be read now. */
	readonly #due = $derived(this.#waiting.flatMap((wish) => dueNow(wish) ?? []));
	readonly #waitingPages = $derived(
		new Set(this.#due.flatMap(({ page, scan }) => (scan ? library.pagesBeside(page) : [page]))),
	);

	/** The page that the pipeline reads: its region → the group it is written in, and that group's lines by their id. */
	#piped: ImageDocument | null = null;
	#groups = new Map<string, LineGroup>();
	#lines = new Map<number, Line>();

	/** Since when the archive has given no pictures of what is to be read there; null while it does. */
	picturesAway = $state.raw<Absence | null>(null);

	#stopped = false;
	/** By page, until it is read again. */
	readonly #setbacks = new OfPages<Setback>();
	/** By page, until it is read again: its former text, where the last reading took the place of that and it is kept. */
	readonly #formers = new OfPages<TextVersion>();
	readonly #lost = new OfPages<Lost>();
	readonly #guesses = new OfPages<{ lines: number }>();
	/** By page: the region of it that was read last, where that was not the page, or the line of which it is the box. */
	readonly #regions = new WeakMap<ImageDocument, Pick<Wish, 'line' | 'asTable'> & { rect: Rect }>();
	/** What the engine broke down over, one after another, and what it was about to read when it failed. */
	#broken: readonly Wish[] = [];
	/** What waited when it failed. */
	#dropped: readonly Wish[] = [];
	/** What a failure of the engine left undone: what it broke down over first, then what waited. */
	#left: { failure: Failure | null; wishes: readonly Wish[] } = { failure: null, wishes: [] };

	constructor() {
		const { lines } = engine;
		lines.onLayoutDetected = (_, regions) => {
			const page = this.#piped;
			if (!page) return;
			page.nothingFound = regions.length === 0;
			for (const i of readingOrder(regions)) {
				const { x, y, w, h, label, confidence } = regions[i];
				const name = `${label} (${Math.round(confidence * 100)}%)`;
				this.#readGroup(page, this.#newGroup(page, { x, y, w, h }, name));
			}
		};
		lines.onRegionDetected = (_, regionId, _start, found) => this.#take(regionId, found);
		lines.onToken = (_, id, text) => {
			const line = this.#lines.get(id);
			if (line) line.text = text;
		};
		lines.onLineComplete = (_, id, { words, failed, ...read }) => {
			const line = this.#lines.get(id);
			const page = this.#piped;
			if (!line || !page) return;
			Object.assign(line, read, { complete: failed === undefined, failed });
			line.words = words && frozen(readWords(read.text, words));
			library.changed(page);
		};
	}

	/** Whether something is read, or waits for the engine to be loaded or for the archive's pictures. */
	get busy(): boolean {
		return this.#lanes > 0 || this.picturesAway !== null;
	}

	/** The pages that are read now. */
	readonly pages: readonly ImageDocument[] = $derived(this.#now.map(({ page }) => page));

	/** Where the model has looked on the page so far, piece by piece, while it reads it and if it says so. */
	lookedOn(page: ImageDocument): readonly Looked[] {
		return engine.blocks.underWay(page.id)?.looked ?? [];
	}

	/** How many pages are read before this one, which waits for its turn. */
	ahead(page: ImageDocument): number {
		return [...this.#waitingPages].indexOf(page) + this.#now.length;
	}

	/** What was read since there was last nothing to read: in the run under way, or in the last one. */
	get done(): ImageDocument[] {
		return this.#done.filter((page) => library.page(page.id) === page);
	}

	/** The person stopped the last run. */
	get stopped(): boolean {
		return this.#stopped;
	}

	/** Which page of the run it is at, and how many they are. */
	readonly progress: { at: number; of: number } = $derived.by(() => {
		const before = this.#done.filter((page) => !this.pages.includes(page));
		const all = new Set([...before, ...this.pages, ...this.#waitingPages]);
		return { at: before.length + 1, of: all.size };
	});

	/** The same in words, with the time that is left where that can be told; empty when nothing is read. */
	readonly howFar: string = $derived.by(() => {
		if (this.#now.length === 0) return this.picturesAway ? t('read.waits') : '';
		if (engine.serverIsBusy && !this.pages.some((page) => this.#isWritten(page)))
			return t('read.waits.server');
		const { at, of } = this.progress;
		if (of === 1) return t('page.status.reading');
		const left = this.#timeLeft();
		const reads = t('read.at', { n: at, total: of });
		return left === null ? reads : `${reads}, ${leftInWords(left)}`;
	});

	/** Told in scans, since one that waits may yet be cut into two pages. Regions take no time to speak of. */
	#timeLeft(): number | null {
		const now = this.pages.map(scanOf);
		const others = new Set(this.#due.flatMap(({ page, rect }) => (rect ? [] : scanOf(page))));
		for (const scan of now) others.delete(scan);
		const took = [...this.#took].flatMap(([scan, ms]) => (now.includes(scan) ? [] : ms));
		const spent = (this.#took.get(now[0]) ?? 0) + this.#spent;
		return timeLeft(took, others.size / now.length, spent);
	}

	/** What is done with the page now, in words; null where it is not read. */
	stepOf(page: ImageDocument): string | null {
		if (this.statusOf(page) !== 'reading') return null;
		if (this.#settling.has(page)) return t('scan.found.looking');
		// One answers with the whole page at once, and the other says nothing until it begins to write.
		if (engine.served || engine.id === 'endpoint' || engine.id === 'claude') {
			if (this.#isWritten(page)) return t('reader.readStep.write');
			return t(
				engine.id === 'claude'
					? 'read.step.claude'
					: engine.serverIsBusy
						? 'read.step.busy'
						: 'read.step.server',
			);
		}
		if (engine.gives === 'lines') {
			const { linesLeft: n } = engine.lines;
			if (!n) return t('read.step.finding');
			return amountOf('read.step.left', n);
		}
		const { step } = engine.blocks.client.state;
		if (step === 'prepare') return t('reader.readStep.prepare');
		if (step === 'decode') return t('reader.readStep.write');
		// The model takes in all that it is to read at once before the first word.
		const isPart = this.#now.some((wish) => wish.page === page && wish.rect);
		return t(isPart ? 'reader.readStep.vision.region' : 'reader.readStep.vision');
	}

	/**
	 * How much of the page the model has taken in before it writes, from 0 to 1, and in how many milliseconds it will have;
	 * null where it does not say.
	 */
	takenIn(page: ImageDocument): { share: number; left: number } | null {
		const { step, progress = 0, since = 0 } = engine.blocks.client.state;
		if (step !== 'vision' || progress === 0 || this.statusOf(page) !== 'reading') return null;
		const share = progress / 100;
		return { share, left: ((Date.now() - since) * (1 - share)) / share };
	}

	/** The page reader has begun to write the page's text. */
	#isWritten(page: ImageDocument): boolean {
		const now = engine.blocks.underWay(page.id)?.readId;
		return now !== undefined && page.groups.some(({ readId }) => readId === now);
	}

	/** What came in the way of reading the page again, so that its former text is there still. */
	setbackOf(page: ImageDocument): Setback | undefined {
		return this.#setbacks.get(page);
	}

	/** What the page said before it was read again, as the version of it that this is now. */
	formerOf(page: ImageDocument): TextVersion | undefined {
		return this.#formers.get(page);
	}

	/** How many words of the lines there were are missing in the table that the page's last reading made of them. */
	lostIn(page: ImageDocument): Lost | undefined {
		return this.#lost.get(page);
	}

	/** How many lines of the page's last reading were left out, since the model had only guessed them. */
	guessesIn(page: ImageDocument): number {
		return this.#guesses.get(page)?.lines ?? 0;
	}

	/**
	 * The region that the last reading of the page was of, whatever came of it, and the line where it was one's box;
	 * undefined where it was the page.
	 */
	lastRegion(page: ImageDocument): { rect: Rect; line?: Line; asTable?: boolean } | undefined {
		const last = this.#regions.get(page);
		return last && { ...last, line: page.lines.find(({ id }) => id === last.line) };
	}

	statusOf(page: ImageDocument): PageStatus {
		// What was in hand when a server went away is read again when that is back.
		if (this.pages.includes(page)) return engine.phase === 'away' ? 'waiting' : 'reading';
		return this.#waitingPages.has(page) ? 'waiting' : outcomeOf(page);
	}

	/** Whether another engine may be chosen: not while this one reads, but while it or pictures are only waited for. */
	get mayChange(): boolean {
		return this.#lanes === 0 || engine.phase === 'away';
	}

	/** The page is read, or waits for its turn. */
	isAsked(page: ImageDocument): boolean {
		return this.pages.includes(page) || this.#waitingPages.has(page);
	}

	/**
	 * What the reading of the page has come to; null while the whole of it is read, when half a page is no result. While that
	 * waits for a server it is what the former one came to, whose text is shown.
	 */
	resultOf(page: ImageDocument): Outcome | null {
		if (library.showsFormer(page)) return outcomeOf(page);
		return this.#now.some((wish) => wish.page === page && !wish.rect) ? null : outcomeOf(page);
	}

	/**
	 * How many of the pages have been read, how many of those only in part, and whether reading them all leaves none. One
	 * that is read again counts as what it was, and one that is read for the first time not yet.
	 */
	tallyOf(pages: readonly ImageDocument[]): { read: number; partly: number; isAll: boolean } {
		const results = pages.map((page) => {
			const finished = library.finished(page);
			return finished && (finished === page ? outcomeOf(page) : standingOf(finished));
		});
		const count = (...wanted: Outcome[]) =>
			results.filter((result) => result && wanted.includes(result)).length;
		return {
			read: count('read', 'checked', 'partly'),
			partly: count('partly'),
			isAll: count('read', 'checked', 'partly', 'cover', 'empty', 'noPicture') === pages.length,
		};
	}

	/** How many of the pages have been read, if only in part. */
	readIn(pages: readonly ImageDocument[]): number {
		return this.tallyOf(pages).read;
	}

	/** The regions of the page that are asked for and not written on it yet. */
	pendingOn(page: ImageDocument): Rect[] {
		// The pipeline puts the region on the page as a block before it reads it; the others when they have.
		const now = engine.served || engine.gives === 'blocks' ? this.#now : [];
		return [...now, ...this.#due].flatMap(({ page: of, rect }) =>
			rect && of === page ? rect : [],
		);
	}

	/** Read the page, before what waits; `whole`: also where only regions of it were read, which it reads again else. */
	readPage(page: ImageDocument, whole = false): void {
		if (this.pages.includes(page)) return;
		this.#ask([
			wishFor(page, { whole }),
			...this.#waiting.filter((wish) => wish.rect || wish.page !== page),
		]);
	}

	/** Read the pages of a volume, or those that were `picked` in it, after what waits. */
	readPages(pages: readonly ImageDocument[], picked = false): void {
		const more = pages.filter((page) => !this.isAsked(page));
		this.#ask([...this.#waiting, ...more.map((page) => wishFor(page, { unlessCover: !picked }))]);
	}

	/**
	 * Of a volume's pages, or of `picked` ones, those that would be read, but for those that wait for it already.
	 */
	unread(pages: readonly ImageDocument[], picked = false): ImageDocument[] {
		return pages.filter((page) => isLeft(page, picked) && !this.isAsked(page));
	}

	/** `asTable`: the person says that it is a table. One that is read again stays one without that. */
	readRegion(page: ImageDocument, rect: Rect, asTable?: boolean): void {
		this.#askFirst(wishFor(page, { rect, asTable }));
	}

	/** Regions are read in the order they were drawn, and before whole pages. */
	#askFirst(wish: Wish): void {
		const regions = this.#waiting.filter(({ rect }) => rect);
		const pages = this.#waiting.filter(({ rect }) => !rect);
		this.#ask([...regions, wish, ...pages]);
	}

	/** Read a line again in its box as that is now. */
	readLine(page: ImageDocument, { id: line, bbox: { x, y, w, h } }: Line): void {
		this.#askFirst(wishFor(page, { rect: { x, y, w, h }, line }));
	}

	/** Read again, at the size that fits, a page that was too large for the graphics card. */
	readSmaller(page: ImageDocument, read: PageRead): void {
		const rect = read.whole ? undefined : read.rect;
		this.#ask([wishFor(page, { rect, tooLarge: read }), ...this.#waiting]);
	}

	/** The whole pages that are still to be read, or that a failure of the engine left undone. */
	get owed(): Owed[] {
		const wishes = this.busy ? [...this.#now, ...this.#waiting] : this.#left.wishes;
		return wishes.flatMap((wish) => {
			const due = wish.rect || wish.tooLarge ? null : dueNow(wish);
			return due ? { page: due.page, picked: !due.unlessCover } : [];
		});
	}

	/** Try the engine that has failed once more, and go on with what that left undone. False where it is nothing. */
	goOn(): boolean {
		const { failure, wishes } = this.#left;
		if (wishes.length === 0 || failure !== engine.failure) return false;
		this.#ask(wishes);
		return true;
	}

	/**
	 * Stop the reading and drop what waits; a load that it waited for is given up. What was read of a page stays, or its
	 * former text where it was read again.
	 */
	stop(): void {
		const all = [...this.#now, ...this.#waiting];
		this.#waiting = [];
		this.#stopped = true;
		if (engine.phase !== 'ready') engine.unload();
		this.#end(all);
		this.picturesAway?.end();
		this.#endAbsence();
	}

	/** Drop what was asked for in a volume that is about to be closed, and go on with the others. */
	leave(volume: Volume): void {
		if (!this.busy) return;
		const all = [...this.#now, ...this.#waiting];
		if (all.every((wish) => wish.volume === volume)) return this.stop();
		this.#waiting = this.#waiting.filter((wish) => wish.volume !== volume);
		this.#end(all.filter((wish) => wish.volume === volume));
		this.picturesAway?.tryNow();
	}

	#end(wishes: readonly Wish[]): void {
		for (const { course } of wishes) course.stop.abort();
		if (wishes.some(({ page }) => page === this.#piped)) engine.lines.stopAll();
	}

	/** Take a block and its lines from the page, also while it is read. */
	remove(page: ImageDocument, group: LineGroup): void {
		for (const [regionId, { id }] of this.#groups)
			if (id === group.id && this.#piped === page) engine.lines.cancelRegion(regionId);
		edits.remove(page, group);
	}

	#ask(wishes: readonly Wish[]): void {
		this.#left = { failure: null, wishes: [] };
		this.#waiting = wishes;
		if (wishes.length > 0 && !this.busy) this.#begin();
		this.#work();
		if (this.#now.length > 0) this.#seeAhead();
	}

	#begin(): void {
		this.#done = [];
		this.#took = new Map();
		[this.#broken, this.#dropped] = [[], []];
		this.#clock = setInterval(() => this.#tick(), TICK);
	}

	#tick(): void {
		const [first] = this.#now;
		this.#spent = first ? performance.now() - first.course.began : 0;
	}

	/** Have as many work at the queue as the engine reads pages at once. */
	#work(): void {
		const more = Math.min(engine.atOnce - this.#lanes, this.#waiting.length);
		for (let i = 0; i < more; i++) void this.#lane();
	}

	async #lane(): Promise<void> {
		this.#lanes++;
		let last: Wish | null = null;
		try {
			while (this.#waiting.length > 0 && this.#lanes <= engine.atOnce) {
				// That may take hours where it is away, and the page before is read.
				if (engine.phase !== 'ready') this.#now = this.#now.filter((each) => each !== last);
				// Asked before each: another engine may have been chosen meanwhile.
				if (!(await engine.ready())) {
					this.#giveUp();
					break;
				}
				const wish = this.#next(last);
				// Stopped while the engine was loaded, or others have it all.
				if (!wish) break;
				// In the place of the one before, or it would look for a moment as if nothing were read.
				const others = this.#now.filter((each) => each !== last);
				this.#now = [...others, wish];
				last = wish;
				await this.#carryOut(wish);
			}
		} finally {
			this.#now = this.#now.filter((each) => each !== last);
			this.#lanes--;
			if (!this.busy) clearInterval(this.#clock);
		}
	}

	/**
	 * The next one, as it is to be carried out now, for the lane that is done with `last`. What there is nothing left to
	 * read of is dropped on the way.
	 */
	#next(last: Wish | null): Wish | null {
		const others = this.#now.filter((each) => each !== last);
		for (const next of this.#waiting) {
			if (this.#isHeldUp(next)) continue;
			const wish = dueNow(next);
			// The one that reads the page goes on with this.
			if (wish && others.some(({ page }) => page === wish.page)) continue;
			this.#waiting = this.#waiting.filter((each) => each !== next);
			if (wish) return wish;
		}
		return null;
	}

	async #carryOut(wish: Wish): Promise<void> {
		const { page, rect, course } = wish;
		// What another engine took says nothing of this one.
		if (engine.recordName !== this.#readBy) this.#took = new Map();
		this.#readBy = engine.recordName;
		course.began = performance.now();
		this.#tick();
		this.#stopped = false;
		const { signal } = course.stop;
		const isOver = () => signal.aborted || (!!wish.unlessCover && isLeftOut(outcomeOf(page)));
		this.#settling.add(page);
		await this.#settle(wish).finally(() => this.#settling.delete(page));
		if (isOver() || !(await this.#hasPicture(wish))) return;
		// Once more, where its scan had no picture to be looked at until now.
		await this.#settle(wish);
		if (isOver()) return;
		// Meanwhile it may have failed over another page, or the person may have chosen another one.
		const readsStill = await this.#readsStill();
		if (signal.aborted) return;
		if (!readsStill) {
			this.#broken = [...this.#broken, wish];
			return this.#giveUp();
		}
		this.#seeAhead();
		const trouble = await this.#read(wish);
		this.#done = [...this.#done.filter((each) => each !== page), page];
		if (!rect) this.#noteTime(page, performance.now() - course.began);
		if (trouble) this.#broken = [...this.#broken, wish];
		// One that others have found to fail is not mended by what it had still in hand.
		else if (engine.phase !== 'failed') this.#broken = [];
		if (trouble && this.#broken.length === BREAKDOWNS && engine.phase !== 'failed')
			engine.fail(trouble);
		if (engine.phase === 'failed') this.#giveUp();
	}

	/**
	 * Whether it can be read as far as its picture goes: that is here, or will never be. While the archive gives none, it
	 * goes back to where it was in the queue.
	 */
	async #hasPicture(wish: Wish): Promise<boolean> {
		const { page, course } = wish;
		const { signal } = course.stop;
		// A server that is down may take minutes to say nothing.
		const isStillToCome = await Promise.race([library.isStillToCome(page), whenAborted(signal)]);
		if (signal.aborted) return false;
		if (!isStillToCome) return true;
		// Whatever has come of its scan came without the whole picture.
		course.settled = undefined;
		const before = ({ course: { began } }: Wish): boolean => began > 0 && began < course.began;
		this.#waiting = this.#waiting.toSpliced(this.#waiting.findLastIndex(before) + 1, 0, wish);
		if (!this.picturesAway) void this.#awaitPictures();
		return false;
	}

	/** Ask the archive again, after longer and longer waits, until it gives pictures or nothing waits for them. */
	async #awaitPictures(): Promise<void> {
		const absence = new Absence();
		this.picturesAway = absence;
		while (await absence.wait()) {
			const first = this.#waiting.find((wish) => this.#isHeldUp(wish))?.page;
			if (!first || (await library.givesAgain(first))) break;
		}
		// Stopped meanwhile, it may be away anew for another run.
		if (this.picturesAway === absence) this.#endAbsence();
	}

	/** The archive gives pictures again, or nothing waits for them any more. */
	#endAbsence(): void {
		this.picturesAway = null;
		this.#work();
		if (!this.busy) clearInterval(this.#clock);
	}

	/** It waits for the archive's pictures; the others are read meanwhile. */
	#isHeldUp({ volume }: Wish): boolean {
		return this.picturesAway !== null && volume?.kind === 'archive';
	}

	/** Whether the engine can read what it was to read next. One that has failed is started again by the person alone. */
	async #readsStill(): Promise<boolean> {
		return engine.phase !== 'failed' && (await engine.ready());
	}

	/** The engine cannot read. What waits is dropped, and is there for another try where it has failed. */
	#giveUp(): void {
		this.#dropped = [...this.#dropped, ...this.#waiting];
		this.#waiting = [];
		this.picturesAway?.tryNow();
		const { phase, failure } = engine;
		if (phase === 'failed') this.#left = { failure, wishes: [...this.#broken, ...this.#dropped] };
	}

	/** Make those ready that come next, while others are read. */
	#seeAhead(): void {
		const next: Wish[] = [];
		for (const wish of this.#waiting) {
			if (next.length === engine.atOnce) break;
			if (!this.#isHeldUp(wish) && dueNow(wish)) next.push(wish);
		}
		// Of the scans that wait to be looked at the one that is asked for last goes first.
		for (const wish of next.toReversed()) void this.#makeReady(wish);
	}

	/** Have its scan looked at, and its picture fetched and made ready for the model. */
	async #makeReady(wish: Wish): Promise<void> {
		await this.#settle(wish);
		const next = this.#waiting.find(isSame(wish));
		// Its turn has come, or it was dropped.
		if (!next) return;
		const due = dueNow(next);
		// It is a cover, and the one after it is next.
		if (!due) return this.#seeAhead();
		const { page, rect, tooLarge } = due;
		if (engine.gives === 'blocks' && !rect && !tooLarge) await engine.blocks.prepare(page.id);
		else await library.picture(page);
	}

	#noteTime(page: ImageDocument, ms: number): void {
		const scan = scanOf(page);
		this.#took = new Map([...this.#took, [scan, (this.#took.get(scan) ?? 0) + ms]]);
	}

	/** Have its scan made into its pages, once: before its turn, or when that has come. */
	#settle(wish: Wish): Promise<void> {
		return (wish.course.settled ??= this.#cut(wish));
	}

	/** The right page of an opening comes straight after the left one. */
	async #cut(wish: Wish): Promise<void> {
		const { page, corrected, course, unlessCover } = wish;
		if (!wish.scan) return;
		const { length } = library.pagesBeside(page);
		const { signal } = course.stop;
		const tooLong = AbortSignal.any([signal, AbortSignal.timeout(PATIENCE)]);
		if (!(await scans.settle(page, tooLong))) {
			// There was no picture to look at: once more when its turn comes.
			course.settled = undefined;
			return;
		}
		if (signal.aborted) return;
		// Where its turn has not come, it waits for the left page alone from now on.
		this.#waiting = this.#waiting.map((each) =>
			isSame(wish)(each) ? { ...each, scan: false } : each,
		);
		const [, right] = library.pagesBeside(page);
		if (!right || this.isAsked(right) || (length > 1 && !isLeft(right, true))) return;
		const after = this.#waiting.findIndex(isSame(wish)) + 1;
		this.#waiting = this.#waiting.toSpliced(after, 0, {
			...wishFor(right, { unlessCover }),
			corrected,
		});
		this.#work();
	}

	/**
	 * Read the page or a region of it. Text that was there gives way only to a reading that came to something, and what a
	 * person has corrected only where they knew of it. An engine that breaks down over it is started anew, or waited for
	 * where it is away, and gets a second try; what is wrong with it, where that was no help.
	 */
	async #read(wish: Wish): Promise<Failure | null> {
		const { page, rect, line, asTable, course } = wish;
		if (rect) this.#regions.set(page, { rect, line, asTable });
		else this.#regions.delete(page);
		this.#setbacks.delete(page);
		this.#formers.delete(page);
		this.#lost.delete(page);
		this.#guesses.delete(page);
		const corrected = correctedOn(page, wish);
		if (corrected > wish.corrected) {
			this.#setbacks.set(page, { why: 'corrected' });
			return null;
		}
		library.hold(page);
		edits.beforeReading(page);
		const { lineCounter } = page;
		let trouble = await this.#try(wish);
		const { signal } = course.stop;
		const mayTry = () =>
			!signal.aborted && engine.phase !== 'failed' && !edits.changedWhileRead(page);
		let isCorrected = false;
		if (trouble && mayTry()) {
			const isBack = await this.#backWith(page);
			const former = library.formerOf(page);
			// Until it is back the person may have corrected what there is of the page, or closed its volume.
			isCorrected = isBack && !!former && correctedOn(former, wish) > corrected;
			if (isCorrected) trouble = null;
			else if (isBack && mayTry()) {
				if (former) putBack(page, former);
				// The page is not what took the time until then.
				course.began = performance.now();
				trouble = await this.#try(wish);
			}
		}
		if (trouble && signal.aborted) {
			endStopped(page);
			trouble = null;
		}
		const former = library.formerOf(page);
		// Its volume was closed.
		if (!former) return trouble;
		const came = page.lines.filter(({ id }) => id >= lineCounter || id === line);
		const setback =
			!isBare(former) &&
			!edits.changedWhileRead(page) &&
			((isCorrected ? null : this.#setback(wish, came, trouble)) ??
				(correctedOn(former, wish) > corrected ? ({ why: 'corrected' } as const) : null));
		if (setback) {
			putBack(page, former);
			this.#guesses.delete(page);
			this.#setbacks.set(page, setback);
		} else {
			const isWholeRead = line === undefined && !rect && page.reads?.at(-1)?.whole;
			const isBySwemotron = !engine.served && engine.model?.id === 'page-reader';
			if (isWholeRead && isBySwemotron && !edits.changedWhileRead(page)) setNotesApart(page);
			nameNotes(page, former, lineCounter);
		}
		const [isBack, isWhole] = [!!setback, !rect];
		const isFirst = isBare(former);
		if (!isBack && page.groups.length > 0 && (isWhole || isFirst)) page.made = { at: Date.now() };
		const version = edits.readAgain(page, former, { isBack, isWhole });
		if (version) this.#formers.set(page, version);
		if (!isBack) {
			const lines = new Set(came.map(({ id }) => id));
			edits.replaceListed(page, ownWordsOn(page, ownWords.now, lines));
		}
		const isOne = page.groups.some((group) => group.lineIds[0] === came[0]?.id && isTable(group));
		if (asTable && isOne && !isBack) {
			const now = new Set(page.lines.map(({ id }) => id));
			const gone = former.lines.filter(({ id }) => !now.has(id));
			this.#lost.set(page, lostWords(textsOf(gone), textsOf(came)));
		}
		library.release(page);
		library.changed(page);
		// At once, and the page is still to be read until then: what a model took its time for does not go with a window that
		// is closed now.
		await library.keepNow();
		return trouble;
	}

	/**
	 * Wait until the engine can read again, and say whether it can. The page has its former text until then, where it had
	 * any: that may take hours.
	 */
	async #backWith(page: ImageDocument): Promise<boolean> {
		const former = library.formerOf(page);
		if (former && former.groups.length > 0) library.showFormer(page);
		try {
			return await engine.ready();
		} finally {
			library.hideFormer(page);
		}
	}

	/** What is wrong with the engine, where it broke down over the page. What it holds is let go of then. */
	async #try(wish: Wish): Promise<Failure | null> {
		const { page, rect, tooLarge } = wish;
		const { signal } = wish.course.stop;
		const { round, facts } = engine;
		const { lineCounter } = page;
		const before = new Set(page.reads?.map(({ id }) => id));
		// Only an engine that reads line by line reads one as it stands: for the others its box is a region.
		const isOfLines = !engine.served && engine.gives === 'lines';
		const line = isOfLines ? page.lines.find(({ id }) => id === wish.line) : undefined;
		page.failure = undefined;
		page.nothingFound = undefined;
		if (wish.whole)
			removeGroups(
				page,
				page.groups.map(({ id }) => id),
			);
		const room = rect && !line ? makeRoom(page, rect) : undefined;
		const asTable = wish.asTable || (!!room?.again && isTable(room.again));
		const standstill = watchScreen(engine.model && engine.fit?.on);
		const began = performance.now();
		let error: unknown;
		try {
			if (engine.served) await this.#askServer(wish, engine.served);
			else if (isOfLines) await this.#readLines(wish, line);
			else if (tooLarge) await engine.blocks.readScaledDown(page.id, tooLarge, signal);
			else if (rect) await engine.blocks.readRegion(page.id, rect, signal, asTable);
			else await engine.blocks.readDocument(page.id, signal);
			// Of a part that a person had read they get all there is.
			if (!rect && engine.gives === 'blocks' && !engine.served && !signal.aborted)
				this.#guesses.set(page, { lines: dropGuesses(page, lineCounter) });
			if (page.imageError) page.failure ??= { detail: page.imageError };
		} catch (thrown) {
			error = thrown;
			await windowStays(signal);
			// What it says of having been stopped is no failure.
			if (!signal.aborted) page.failure = failureOf(thrown as Error);
		}
		room?.close();
		const failure = failureOn(page);
		const took = performance.now() - began;
		const lines = page.lines.filter(({ id }) => id >= lineCounter || id === line?.id).length;
		const isCut = page.reads?.some((read) => !before.has(read.id) && read.status === 'incomplete');
		const outcome =
			(signal.aborted && 'stopped') ||
			(failure && 'failed') ||
			(isCut && 'incomplete') ||
			(lines > 0 ? 'read' : 'nothing');
		const of = line ? 'line' : rect ? 'region' : 'page';
		note(TROUBLED.has(outcome) ? 'warning' : 'info', 'page.read', `A ${of} ${SAID[outcome]}`, {
			facts: {
				...facts,
				of,
				outcome,
				lines,
				...standstill(),
				...(failure?.trouble && { trouble: failure.trouble }),
			},
			took,
			...(outcome === 'failed' && { error: error ?? failure?.detail }),
		});
		const { model, fit } = engine;
		const isWhole = !rect && !tooLarge && !page.nothingFound;
		if (model && fit?.on && isWhole && !failure && !signal.aborted)
			notePace(model.id, fit.on, took);
		if (!failure?.trouble || signal.aborted) return null;
		// Of several pages that it broke down over at once the first one sees to it.
		if (engine.round === round) engine.letGo();
		return failure;
	}

	/**
	 * What kept the reading that has just ended from coming to something; null where it did. `came`: its lines; `trouble`:
	 * what is wrong with the engine, which a page that has its former text again does not say.
	 */
	#setback(
		{ page, line: again, course }: Wish,
		came: readonly Line[],
		trouble: Failure | null,
	): Setback | null {
		if (course.stop.signal.aborted) return { why: 'stopped' };
		const failure = failureOn(page) ?? trouble;
		if (failure) {
			const tooLarge = failedRead(page);
			return { why: 'failed', failure, ...(tooLarge?.fitSide && { tooLarge }) };
		}
		// A line may be there and say nothing, but for the one that was read again.
		if (came.some(({ id, text, failed }) => text || (failed === undefined && id !== again)))
			return null;
		const detail = came.find(({ failed }) => failed)?.failed;
		return detail ? { why: 'failed', failure: { detail } } : { why: 'nothing' };
	}

	/** Have a server read the page, or each region that is on it already, as the pipeline does. */
	async #askServer({ page, rect, course }: Wish, model: ProtocolReader): Promise<void> {
		const { signal } = course.stop;
		const picture = await library.picture(page);
		if (!picture || signal.aborted) return;
		const read = (box?: Rect) => model.read(picture, { id: page.id, box, signal });
		clearFailedReads(page);
		const again = rect ? [] : regionsOf(page);
		if (model.takesBox && again.length > 0) {
			for (const group of again) {
				const lines = (await read(group.rect)).flatMap(({ lines }) => lines);
				// Taken away meanwhile.
				if (page.groups.includes(group)) this.#fill(page, group, lines);
			}
			return;
		}
		const blocks = await read(rect);
		if (!rect)
			removeGroups(
				page,
				page.groups.map(({ id }) => id),
			);
		page.nothingFound = !rect && blocks.length === 0;
		for (const { rect: at, name, lines, whole } of blocks) {
			const group = this.#newGroup(page, at, name, !!rect);
			if (whole) group.reader = true;
			this.#fill(page, group, lines);
		}
	}

	/** Write lines that are read already into a group, in place of its own. */
	#fill(page: ImageDocument, group: LineGroup, lines: readonly FoundLine[]): void {
		const old = new Set(group.lineIds);
		page.lines = page.lines.filter(({ id }) => !old.has(id));
		group.reshaped = undefined;
		group.model = engine.recordName;
		freezeLists(lines);
		group.lineIds = lines.map((line) => {
			const id = page.lineCounter++;
			page.lines.push({ id, ...line, complete: true });
			return id;
		});
	}

	/** `line`: only that one, in the box that it has. */
	async #readLines({ page, rect, course }: Wish, line?: Line): Promise<void> {
		const picture = await library.picture(page);
		if (!picture || course.stop.signal.aborted) return;
		this.#piped = page;
		const pipeline = engine.lines;
		pipeline.error = null;
		pipeline.addImage(page.id, picture);
		// What an earlier read of the page reader's left behind is no reading of this one's.
		clearFailedReads(page);
		try {
			const again = rect ? [] : regionsOf(page);
			for (const group of again) this.#readGroup(page, group);
			if (line) {
				Object.assign(line, UNREAD);
				this.#lines.set(line.id, line);
				pipeline.transcribeLine(page.id, line.id, $state.snapshot(line.bbox));
			} else if (again.length === 0) {
				const plan = rect
					? [{ rect, whole: false, replaces: [] }]
					: rereadPlan(page, page.imageSize!);
				removeGroups(
					page,
					plan.flatMap(({ replaces }) => replaces),
				);
				if (plan[0].whole) void pipeline.run(page.id);
				else
					for (const { rect } of plan)
						this.#readGroup(page, this.#newGroup(page, rect, undefined, true));
			}
			await pipeline.whenIdle();
			if (pipeline.error) page.failure = failureOf(pipeline.error);
		} finally {
			pipeline.removeImage(page.id);
			this.#piped = null;
			this.#groups.clear();
			this.#lines.clear();
		}
	}

	#newGroup(page: ImageDocument, rect: Rect, name?: string, drawn = false): LineGroup {
		const id = `group-${++page.groupCounter}`;
		addGroup(page, {
			id,
			name: name ?? t('group.name', { n: page.groupCounter }),
			...(drawn && { drawn }),
			lineIds: [],
			collapsed: false,
			rect,
			model: engine.recordName,
		});
		// Through the page, whose objects are the reactive ones.
		return page.groups.find((group) => group.id === id)!;
	}

	/** Have the group's region read, in place of what was read in it. */
	#readGroup(page: ImageDocument, group: LineGroup): void {
		const { x, y, w, h } = group.rect!;
		const old = new Set(group.lineIds);
		if (old.size > 0) page.lines = page.lines.filter(({ id }) => !old.has(id));
		group.reshaped = undefined;
		group.lineIds = [];
		group.model = engine.recordName;
		this.#groups.set(engine.lines.transcribeRegion(page.id, x, y, w, h), group);
	}

	/** The lines found in a region, put on the page before their text is read. Their ids. */
	#take(regionId: string, found: readonly BBox[]): number[] {
		const page = this.#piped;
		const group = this.#groups.get(regionId);
		if (!page || !group) return [];
		const lines = found.map((bbox) => ({ bbox, text: '', confidence: 0, complete: false }));
		freezeLists(lines);
		const ids = lines.map((line) => {
			const id = page.lineCounter++;
			page.lines.push({ id, ...line });
			this.#lines.set(id, page.lines.at(-1)!);
			return id;
		});
		group.lineIds = ids;
		library.changed(page);
		return ids;
	}
}

/** The scan that the page is on, by the id of its first page. */
const scanOf = (page: ImageDocument): string => library.pagesBeside(page)[0]?.id ?? page.id;

/** `what` of the page is asked for, where that is not all of it. */
function wishFor(page: ImageDocument, what: Partial<Wish> = {}): Wish {
	const part = $state.snapshot(page.part);
	const isScan = !part?.side && !what.rect && !what.tooLarge;
	const volume = library.volumeOf(page);
	const course = { stop: new AbortController(), began: 0 };
	const wish = { page, volume, part, scan: isScan, corrected: 0, course, ...what };
	return { ...wish, corrected: correctedOn(page, wish) };
}

const whenAborted = (signal: AbortSignal): Promise<void> =>
	new Promise((resolve) => signal.addEventListener('abort', () => resolve(), { once: true }));

/**
 * A wish as it is to be carried out now. Its scan may have been made into other pages since: a region is then on the one
 * that its middle lies on. Null where there is nothing left to read, as in a volume that was closed, and for a cover that
 * was asked for with its volume.
 */
function dueNow(wish: Wish): Wish | null {
	const { page, volume, part, rect, unlessCover } = wish;
	if (library.volumeOf(page) !== volume) return null;
	if (unlessCover && isLeftOut(outcomeOf(page))) return null;
	const now = library.page(page.id);
	if (!rect || (now && isSamePart(now.part, part))) return now ? { ...wish, page: now } : null;
	const onScan = part ? scanRect(part, rect) : rect;
	const middle = { x: onScan.x + onScan.w / 2, y: onScan.y + onScan.h / 2 };
	const home = library.pagesBeside(page).find(({ part }) => !part || isOnPart(part, middle));
	if (!home) return null;
	// Its line has another id there, and what was too large was another picture.
	return {
		...wish,
		page: home,
		part: $state.snapshot(home.part),
		rect: home.part ? pageRect(home.part, within(onScan, home.part.rect)) : onScan,
		line: undefined,
		tooLarge: undefined,
	};
}

/** As much of a rectangle as lies in another one. */
function within({ x, y, w, h }: Rect, by: Rect): Rect {
	const [left, top] = [Math.max(x, by.x), Math.max(y, by.y)];
	const [right, bottom] = [Math.min(x + w, by.x + by.w), Math.min(y + h, by.y + by.h)];
	return { x: left, y: top, w: right - left, h: bottom - top };
}

/** How many of the lines that would give way to a reading a person has corrected or checked. */
function correctedOn(on: Content, { rect, line }: Pick<Wish, 'rect' | 'line'>): number {
	const lines =
		line !== undefined
			? on.lines.filter(({ id }) => id === line)
			: rect
				? givingWay(on, rect).lines
				: on.lines;
	return lines.filter(isWorkedOn).length;
}

/** What a line is before it is read, but for its place on the page. */
const UNREAD = {
	text: '',
	confidence: 0,
	complete: false,
	failed: undefined,
	edited: undefined,
	read: undefined,
	checked: undefined,
	reshaped: undefined,
	words: undefined,
	placed: undefined,
	stale: undefined,
} satisfies Partial<Record<keyof Line, unknown>>;

/** The regions of the page, where all its text was read in lines: they are read again as they are, with their names. */
const regionsOf = ({ groups }: ImageDocument): LineGroup[] =>
	groups.every(({ rect, reader }) => rect && !reader) ? [...groups] : [];

/**
 * Call the notes in the page's margin so, of the regions that were read just now: those with lines from `since` on. No
 * other region changes, for a person has seen what the others are.
 */
function nameNotes(page: ImageDocument, former: Content, since: number): void {
	const notes = marginNotes(page).filter(
		(group) =>
			group.lineIds.some((id) => id >= since) &&
			// A server that has a word of its own for the region knows what it is.
			(group.blockClass || !hasOwnName(group)),
	);
	for (const group of notes) {
		if (!hasOwnName(group)) group.name = readerName('Marginalia', group.id);
		group.blockClass = 'Marginalia';
	}
	// A page reader says itself in what order its regions are read. The others' are in that of their places, but for those
	// that were there before, which a person may have moved.
	const isInOrder = !engine.served && engine.gives === 'blocks';
	if (isInOrder || edits.changedWhileRead(page)) return;
	const known = new Set(former.groups.map(({ id }) => id));
	const added = notes.filter(({ id }) => !known.has(id));
	if (added.length > 0) page.groups = withNotesInPlace(page.groups, added);
}

/** Its reading broke off, and a person has stopped it before it was tried again: that is no failure of the page. */
function endStopped(page: ImageDocument): void {
	page.failure = undefined;
	for (const read of page.reads ?? [])
		if (read.status === 'error') Object.assign(read, { status: 'stopped', failure: undefined });
}

export const reading = new Reading();
