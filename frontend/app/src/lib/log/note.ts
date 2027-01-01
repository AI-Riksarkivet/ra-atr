/**
 * What the app does and what goes wrong, noted as it happens. The log keeps it for the person (`log.svelte.ts`). A worker
 * notes in the same way, and the page that has started it takes that over (`overhear`).
 */

export type Level = 'info' | 'warning' | 'error';

/** What a note is about. The word before the dot is the part of the app. */
export type Name =
	| 'app.break'
	| 'app.fault'
	| 'app.open'
	| 'app.page'
	| 'app.part'
	| 'archive.open'
	| 'copy.send'
	| 'engine.fail'
	| 'engine.rest'
	| 'engine.start'
	| 'files.open'
	| 'model.keep'
	| 'page.picture'
	| 'page.read'
	| 'page.words'
	| 'scan.look'
	| 'page.tags'
	| 'picture.kinds'
	| 'picture.like'
	| 'search.meaning'
	| 'shelf.keep'
	| 'shelf.read'
	| 'volume.export'
	| 'volume.replace'
	| 'page.own-words'
	| 'page.again'
	| 'page.part'
	| 'volume.tags'
	| 'volume.save'
	| 'worker.fault';

/** Facts that are words, each out of a short list. */
type Word =
	| 'engine'
	| 'format'
	| 'in'
	| 'kind'
	| 'of'
	| 'on'
	| 'outcome'
	| 'pack'
	| 'trouble'
	| 'version'
	| 'while'
	| 'worker';

export type Amount =
	| 'files'
	| 'gained'
	| 'imageSeconds'
	| 'lines'
	| 'missing'
	| 'pages'
	| 'places'
	| 'stillSeconds';

/**
 * What is known beside the sentence. Nothing of what is on a page, of what a file is called or of where a server is: what
 * is noted may leave the computer, in a report that the person sends or with the telemetry of whoever runs the app.
 */
export type Facts = Readonly<Partial<Record<Word, string> & Record<Amount, number>>>;

/** What an error says of itself. It may hold an address or a name, which stay behind when it leaves (`leaving.ts`). */
export interface Fault {
	type: string;
	message: string;
	stack?: string;
}

export interface Note {
	/** When, in milliseconds since 1970. */
	at: number;
	level: Level;
	name: Name;
	/**
	 * The same as a sentence, in English in either language of the interface: whoever is asked for help reads it. It is
	 * alike in all notes of a kind; what differs is in `facts`.
	 */
	what: string;
	facts?: Facts;
	/** How long it took, in milliseconds. */
	took?: number;
	/** What each step had of that, by its name. */
	steps?: Readonly<Record<string, number>>;
	fault?: Fault;
}

type Listener = (note: Note) => void;

const listeners = new Set<Listener>();
/** What was noted before anybody listened. */
const early: Note[] = [];

const isWorker = 'WorkerGlobalScope' in globalThis;

export function note(
	level: Level,
	name: Name,
	what: string,
	{ error, ...more }: Pick<Note, 'facts' | 'took' | 'steps'> & { error?: unknown } = {},
): void {
	const noted: Note = { at: Date.now(), level, name, what, ...more };
	if (more.took !== undefined) noted.took = Math.round(more.took);
	if (error !== undefined) noted.fault = faultOf(error);
	if (level !== 'info')
		console[level === 'error' ? 'error' : 'warn'](`${what}.`, more.facts ?? '', error ?? '');
	if (isWorker) postMessage({ noted });
	else hand(noted);
}

function hand(noted: Note): void {
	if (listeners.size === 0) early.push(noted);
	for (const listener of listeners) listener(noted);
}

/** Be told of every note from now on, until the returned function is called; the first one to listen, also of those before. */
export function onNote(listener: Listener): () => void {
	listeners.add(listener);
	for (const noted of early.splice(0)) listener(noted);
	return () => void listeners.delete(listener);
}

/** A page that is being left is gone after this long, in milliseconds. */
const LEAVING = 1000;

/** Take over what a worker notes, and note where it breaks off. `name`: what it does. */
export function overhear(worker: Worker, name: string): Worker {
	worker.addEventListener('message', (e: MessageEvent<{ noted?: Note } | undefined>) => {
		const noted = e.data?.noted;
		if (!noted) return;
		// It is no answer to what the worker was asked.
		e.stopImmediatePropagation();
		hand(noted);
	});
	worker.addEventListener('error', ({ message, filename, lineno }) => {
		const say = (error: string): void =>
			note('error', 'worker.fault', 'A worker broke off', { facts: { worker: name }, error });
		if (message) say(`${message} (${filename}:${lineno})`);
		// It says nothing of itself where its own script could not be had. That is a fault only if the page is still here a
		// moment later: Safari breaks off what is being fetched for a page that a person leaves.
		else setTimeout(() => say('Its script did not load'), LEAVING);
	});
	return worker;
}

/** So many places of the program are kept of where an error came from. */
const PLACES = 12;
/** So many letters of what it says. A server may repeat all that it was sent, with the picture of a page. */
const LETTERS = 1000;

/** What an error says, with what caused it. */
export function faultOf(error: unknown): Fault {
	if (!(error instanceof Error)) return { type: 'Error', message: String(error).slice(0, LETTERS) };
	const chain = [error];
	for (let { cause } = error; cause instanceof Error && !chain.includes(cause); { cause } = cause)
		chain.push(cause);
	const { name: type = 'Error' } = chain.find(({ name }) => name !== 'Error') ?? {};
	const said = [...new Set(chain.map(({ message }) => message))].join(' ← ');
	const fault: Fault = { type, message: said.slice(0, LETTERS) };
	const places = placesIn(chain.at(-1)!);
	return places ? { ...fault, stack: places } : fault;
}

/** The lines of an error's stack without those that say the message again, as Chrome has them. */
const placesIn = ({ stack = '' }: Error): string =>
	stack
		.split('\n')
		.map((line) => line.trim())
		.filter((line) => /^at |@/.test(line))
		.slice(0, PLACES)
		.join('\n');
