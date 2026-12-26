/** What this browser keeps of the log: that of the last few visits, each in its own place. */
import { count, list, maybe, number, one, shape, text, when, type As } from '#lib/as.ts';
import { keep, recallJson } from '#lib/kept.ts';
import type { Facts, Fault, Level, Name, Note } from './note.ts';

const KEY = 'ra-atr-log';
/** So many visits are kept, with this one. */
const VISITS = 3;

export interface Noted extends Note {
	/** So many times one after the other; the last time is `at`. */
	times?: number;
}

/** What the app is busy with that may be too much for the computer, and with which model. */
export interface Doing {
	what: 'load' | 'read';
	engine: string;
}

export interface Visit {
	id: string;
	/** When it began, in milliseconds since 1970. */
	from: number;
	/** It is busy with this, or was when it ended without a word. */
	doing?: Doing;
	/** It ended in the middle of this. */
	brokeOff?: Doing;
	/** The first one first. */
	notes: readonly Noted[];
}

const doing = shape<Doing>({ what: one('load', 'read'), engine: text });
/** An object with any fields, each of which is one of these. */
const fields =
	<T>(of: As<T>): As<Record<string, T>> =>
	(value) =>
		Object.fromEntries(Object.entries(Object(value)).map(([name, field]) => [name, of(field)]));
const fact = when<string | number>((value) => ['string', 'number'].includes(typeof value));
const noted = shape<Noted>({
	at: number,
	level: one<Level>('info', 'warning', 'error'),
	name: text as As<Name>,
	what: text,
	facts: maybe(fields(fact) as As<Facts>),
	took: maybe(number),
	steps: maybe(fields(number)),
	fault: maybe(shape<Fault>({ type: text, message: text, stack: maybe(text) })),
	times: maybe(count),
});
const visits = list(
	shape<Visit>({
		id: text,
		from: number,
		doing: maybe(doing),
		brokeOff: maybe(doing),
		notes: list(noted),
	}),
);

/** The visits that are kept, the first one first; none where what is there is no log. */
export function keptVisits(): Visit[] {
	try {
		return visits(recallJson(KEY));
	} catch {
		return [];
	}
}

/** Keep a visit as it is now. Another window of the app keeps its own beside it. */
export function keepVisit(visit: Visit): void {
	const others = keptVisits().filter(({ id }) => id !== visit.id);
	const all = [...others, visit].toSorted((a, b) => a.from - b.from);
	keep(KEY, JSON.stringify(all.slice(-VISITS)));
}

export const forgetVisits = (): void => keep(KEY, undefined);

/** Held by a window for as long as it is busy: how others know that it is still there. */
export const lockOf = (id: string): string => `ra-atr-visit-${id}`;

/**
 * The last visit that ended while it was busy and without a word, as when a browser runs out of memory. None where the
 * browser does not say which windows are still there.
 */
export async function lastBrokenOff(among: readonly Visit[]): Promise<Visit | undefined> {
	const busy = among.filter((visit) => visit.doing);
	if (busy.length === 0) return undefined;
	const { held } = (await navigator.locks?.query()) ?? {};
	if (!held) return undefined;
	const there = new Set(held.map(({ name }) => name));
	return busy.findLast(({ id }) => !there.has(lockOf(id)));
}
