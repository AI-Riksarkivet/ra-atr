/** The search by meaning: whether it is wanted, and what each page is about, made ready once and kept. */
import { passagesOf } from '@ra-atr/document';
import { AS_PASSAGE, AS_QUESTION, likeness } from '@ra-atr/reading';
import { leftInWords, timeLeft } from '#lib/engine/time-left.ts';
import { keep, recall } from '#lib/kept.ts';
import { library } from '#lib/library/library.svelte.ts';
import { note } from '#lib/log/note.ts';
import type { ImageDocument } from '#lib/types.ts';
import type { MeaningFailure, Row } from '../../worker-meaning.ts';
import type { Alike } from './by-meaning.ts';
import { meanings, type NoRow } from './meanings.ts';
import type { Part } from './searched.ts';
import { inTurns } from './turns.ts';

const WANTED = 'ra-atr-search-by-meaning';

interface Ready {
	/** The count of the page's changes at that time. */
	changes: number;
	passages: readonly { readonly lines: readonly number[]; readonly row: Row }[];
}

/** How far it has come with the pages that are searched. */
interface Progress {
	/** Pages that are ready, of all that have text. */
	done: number;
	total: number;
	/** `about 5 min left`, once that can be told. */
	left: string | null;
}

class Meaning {
	#isOn = $state(recall(WANTED) !== null);
	/** Pages are being made ready. */
	isBusy = $state(false);
	/** How much of the model has come, in percent, while it is fetched. */
	fetched = $state<number | null>(null);
	/** Null until the pages have been counted. */
	progress = $state.raw<Progress | null>(null);
	/** The person has stopped it: what is ready is searched. */
	isStopped = $state(false);
	failure = $state<MeaningFailure | null>(null);
	/** One more each time that it is worth searching again: pages have been made ready, or a failure may be over. */
	rounds = $state(0);

	#ready = new WeakMap<ImageDocument, Ready>();
	/** More is ready than when it was searched last, made now or on an earlier visit. */
	#hasMore = false;
	#pages: readonly ImageDocument[] = [];
	#asked: { query: string; row: Row } | null = null;

	get isOn(): boolean {
		return this.#isOn;
	}
	set isOn(isOn: boolean) {
		this.#isOn = isOn;
		keep(WANTED, isOn ? 'yes' : undefined);
		this.isStopped = false;
		this.failure = null;
		if (!isOn) meanings.stop();
	}

	stop(): void {
		this.isStopped = true;
		meanings.stop();
	}

	/** After a stop, or a failure. */
	goOn(): void {
		this.isStopped = false;
		this.failure = null;
		this.rounds++;
	}

	get #isWanted(): boolean {
		return this.isOn && !this.isStopped && this.failure === null;
	}

	/** Makes these pages ready, those that are not. While it is at it, these take the place of those before. */
	async makeReady(pages: readonly ImageDocument[]): Promise<void> {
		const areSame =
			pages.length === this.#pages.length && pages.every((page, i) => page === this.#pages[i]);
		if (!areSame) this.#pages = pages;
		if (!this.#isWanted || this.isBusy) return;
		this.isBusy = true;
		const since = performance.now();
		const took: number[] = [];
		try {
			while (this.#isWanted && (await this.#round(took)));
		} finally {
			this.isBusy = false;
			this.fetched = null;
		}
		if (took.length > 0) this.#noteWork(took.length, performance.now() - since);
		if (!this.#hasMore) return;
		this.#hasMore = false;
		this.rounds++;
	}

	#noteWork(pages: number, took: number): void {
		note('info', 'search.meaning', 'Pages were made ready for the search by meaning', {
			facts: { pages },
			took,
		});
	}

	/** False once there is nothing more to do. */
	async #round(took: number[]): Promise<boolean> {
		const pages = this.#pages;
		const missing: ImageDocument[] = [];
		let total = 0;
		const turn = inTurns();
		for (const page of pages) {
			if (page.lines.length === 0) continue;
			total++;
			if (!this.#readyOf(page) && !(await this.#make(page, null))) missing.push(page);
			await turn();
			if (pages !== this.#pages || !this.#isWanted) return true;
		}
		const say = (waiting: number): void => {
			const left = waiting > 0 ? timeLeft(took, waiting, 0) : null;
			const inWords = left === null ? null : leftInWords(left);
			this.progress = { done: total - waiting, total, left: inWords };
		};
		say(missing.length);
		for (const [i, page] of missing.entries()) {
			const since = performance.now();
			const failure = await this.#make(page, (percent) => {
				this.fetched = percent < 100 ? percent : null;
			}).then((is) => (is ? null : this.failure));
			if (failure || !this.#isWanted) return false;
			took.push(performance.now() - since);
			say(missing.length - i - 1);
			if (pages !== this.#pages) return true;
		}
		// One that was ready may say something else by now.
		return missing.length > 0;
	}

	/**
	 * Of each passage what an earlier time has made of the same text, and the rest by the model; without `fetched` the
	 * model is not asked. False where something is missing still.
	 */
	async #make(page: ImageDocument, fetched: ((percent: number) => void) | null): Promise<boolean> {
		const changes = library.changesOf(page);
		const passages = passagesOf(page);
		const kept = new Map((await library.meaningOf(page)).map(({ text, row }) => [text, row]));
		let made = 0;
		for (const { text } of passages) {
			if (kept.has(text)) continue;
			if (!fetched) return false;
			const row = await meanings.of(AS_PASSAGE + text, fetched);
			this.fetched = null;
			if (!this.#isRow(row)) return false;
			kept.set(text, row);
			made++;
		}
		const all = passages.map(({ lines, text }) => ({ lines, text, row: kept.get(text)! }));
		if (made > 0)
			library.keepMeaning(
				page,
				all.map(({ text, row }) => ({ text, row })),
			);
		this.#ready.set(page, { changes, passages: all.map(({ lines, row }) => ({ lines, row })) });
		this.#hasMore = true;
		return true;
	}

	/** Where it is none, that is said. */
	#isRow(row: Row | NoRow): row is Row {
		if (typeof row !== 'string') return true;
		if (row !== 'stopped') this.failure = row;
		return false;
	}

	#readyOf(page: ImageDocument): Ready | null {
		const ready = this.#ready.get(page);
		return ready?.changes === library.changesOf(page) ? ready : null;
	}

	/** What a question is about; null where no page is ready, or nobody can tell. */
	async ask(query: string): Promise<Row | null> {
		if (this.#asked?.query === query) return this.#asked.row;
		if (this.failure || !this.#pages.some((page) => this.#readyOf(page))) return null;
		const row = await meanings.of(AS_QUESTION + query);
		if (!this.#isRow(row)) return null;
		this.#asked = { query, row };
		return row;
	}

	/** The passage of a page that is most like the question, among those with a line in `part`. */
	mostAlike(question: Row, page: ImageDocument, part: Part): Omit<Alike, 'page'> | null {
		const left = part === page ? null : new Set(part.lines.map(({ id }) => id));
		let best: Omit<Alike, 'page'> | null = null;
		for (const { lines, row } of this.#readyOf(page)?.passages ?? []) {
			if (left && !lines.some((id) => left.has(id))) continue;
			const like = likeness(question, row);
			if (!best || like > best.like) best = { lines, like };
		}
		return best;
	}
}

export const meaning = new Meaning();
