/**
 * What the app has done and what went wrong, in this visit and in the last few before it, for whoever wants to know why
 * something does not work. It stays in this browser until the person sends it somewhere.
 */
import { onNote, type Note } from './note.ts';
import {
	forgetVisits,
	keepVisit,
	keptVisits,
	lastBrokenOff,
	lockOf,
	type Doing,
	type Noted,
	type Visit,
} from './visits.ts';

/** So many notes of a visit are kept. */
const NOTES = 300;
/** So often they are written down, in milliseconds; what went wrong is at once, as the window may not be there for long. */
const EVERY = 1000;

class Log {
	readonly #id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
	readonly #from = Date.now();
	#doing: Doing | undefined;
	#soon: ReturnType<typeof setTimeout> | undefined;
	/** This visit's, the first one first. */
	#notes = $state.raw<readonly Noted[]>([]);
	#before = $state.raw<readonly Visit[]>([]);

	/** The visits that something is known of, the last one first: this one, and those before it. */
	readonly visits: readonly Visit[] = $derived([this.#now(), ...this.#before.toReversed()]);
	/** How often something went wrong in this visit. */
	readonly troubles: number = $derived(this.#notes.filter(({ level }) => level !== 'info').length);

	/** Begin to listen. Once, when the app starts. */
	start(): void {
		this.#before = keptVisits();
		onNote((note) => this.#add(note));
		addEventListener('pagehide', () => this.#keep());
	}

	/**
	 * The app is busy with this until the returned function is called. Should the browser end the window before that, the
	 * next visit knows (`brokenOff`).
	 */
	busyWith(doing: Doing): () => void {
		const over = Promise.withResolvers<void>();
		let isOver = false;
		void navigator.locks?.request(lockOf(this.#id), () => {
			if (isOver) return;
			// Not before the lock is there: another window takes one that is busy without it for broken off.
			this.#doing = doing;
			this.#keep();
			return over.promise;
		});
		const end = () => {
			removeEventListener('pagehide', end);
			isOver = true;
			this.#doing = undefined;
			this.#keep();
			over.resolve();
		};
		// Closing the window is a word.
		addEventListener('pagehide', end);
		return end;
	}

	/** What a visit before this one was busy with when it broke off, told once; null where none did. */
	async brokenOff(): Promise<Doing | null> {
		const broken = await lastBrokenOff(this.#before);
		if (!broken?.doing) return null;
		const { doing, ...visit } = broken;
		const known: Visit = { ...visit, brokeOff: doing };
		keepVisit(known);
		this.#before = this.#before.map((each) => (each.id === known.id ? known : each));
		return doing;
	}

	clear(): void {
		this.#before = [];
		this.#notes = [];
		forgetVisits();
	}

	#now(): Visit {
		return { id: this.#id, from: this.#from, notes: this.#notes, doing: this.#doing };
	}

	#add(note: Note): void {
		this.#notes = withNote(this.#notes, note, NOTES);
		if (note.level === 'error') this.#keep();
		else this.#soon ??= setTimeout(() => this.#keep(), EVERY);
	}

	#keep(): void {
		clearTimeout(this.#soon);
		this.#soon = undefined;
		keepVisit(this.#now());
	}
}

const kindOf = ({ level, name, what, facts, fault }: Note): string =>
	JSON.stringify([level, name, what, facts, fault?.type, fault?.message]);

/** The notes with one more. The same as the last one counts up; past `most`, what is no trouble goes first. */
export function withNote(notes: readonly Noted[], note: Note, most: number): readonly Noted[] {
	const last = notes.at(-1);
	if (last && kindOf(last) === kindOf(note))
		return [...notes.slice(0, -1), { ...note, times: (last.times ?? 1) + 1 }];
	if (notes.length < most) return [...notes, note];
	const idle = notes.findIndex(({ level }) => level === 'info');
	return [...notes.toSpliced(Math.max(idle, 0), 1), note];
}

export const log = new Log();
