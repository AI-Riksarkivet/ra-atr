/**
 * A problem written down for whoever looks into it: what the person says, where the app runs and what it has noted. All of
 * it is shown before it leaves the computer, and names nothing of the person's (`leaving.ts`).
 */
import type { Here } from './here.ts';
import { leaving } from './leaving.ts';
import type { Amount, Note } from './note.ts';
import type { Noted, Visit } from './visits.ts';

const seconds = (ms: number): string => `${(ms / 1000).toFixed(1)} s`;

/** The sentence says these already. */
const SAID = ['of', 'outcome'];
const AMOUNTS: Readonly<Record<Amount, string>> = {
	files: 'files',
	gained: 'words more',
	imageSeconds: 's for the picture of a whole page',
	lines: 'lines',
	missing: 'missing',
	pages: 'pages',
	places: 'places',
	stillSeconds: 's with the screen at a standstill',
};

/** What is known of a note beside its sentence: `Swemotron-HTR, card, 33 lines, 2.9 s`. */
export function detailsOf({ facts = {}, took, steps = {} }: Note): string {
	const known = Object.entries(facts)
		.filter(([name]) => !SAID.includes(name))
		// A word out of a list says by itself what it is.
		.map(([name, fact]) =>
			typeof fact === 'string' ? fact : `${fact} ${AMOUNTS[name as Amount]}`,
		);
	if (took !== undefined) {
		const parts = Object.entries(steps).map(([step, ms]) => `${step} ${seconds(ms)}`);
		known.push(`${seconds(took)}${parts.length > 0 ? ` (${parts.join(', ')})` : ''}`);
	}
	return known.join(', ');
}

const clock = new Intl.DateTimeFormat('sv', { timeStyle: 'medium' });
const day = new Intl.DateTimeFormat('sv', { dateStyle: 'short', timeStyle: 'short' });

/** A note in a line, with those of its fault below it: `12:03:11 error  A page could not be read (…)`. */
export function lineOf(note: Noted): string {
	const { at, level, what, times, fault } = note;
	const details = detailsOf(note);
	const told = fault && leaving(fault);
	return [
		`${clock.format(at)} ${level.padEnd(7)} ${what}${details && ` · ${details}`}${times ? ` · ${times} times` : ''}`,
		...(told ? [`${told.type}: ${told.message}`, ...(told.stack?.split('\n') ?? [])] : []),
	].join('\n    ');
}

/** The log as text, the first line first. */
export function logText(visits: readonly Visit[]): string {
	return visits
		.toReversed()
		.flatMap(({ from, brokeOff, notes }) => [
			`— ${day.format(from)} —`,
			...notes.map(lineOf),
			...(brokeOff ? [`It broke off while it ${doneIn(brokeOff)}`] : []),
		])
		.join('\n');
}

const doneIn = ({ what, engine }: NonNullable<Visit['brokeOff']>): string =>
	what === 'load' ? `started ${engine}` : `read with ${engine}`;

export interface Report {
	/** In the person's words. */
	said: string;
	here: Here;
	/** The log as text; empty where it is not to go along. */
	log: string;
}

/** The report in Markdown. */
export function reportText({ said, here, log }: Report): string {
	const parts = [
		said.trim() && `### What happened\n\n${said.trim()}`,
		`### Where\n\n${here.map(([what, how]) => `- ${what}: ${how}`).join('\n')}`,
		// Three of them would end the block.
		log && `### Log\n\n\`\`\`text\n${log.replaceAll('`', "'")}\n\`\`\``,
	];
	return `${parts.filter(Boolean).join('\n\n')}\n`;
}

/** The first line of what the person says; else what went wrong last. */
export function titleOf(said: string, visits: readonly Visit[]): string {
	const [first] = said.trim().split('\n');
	if (first) return first.length > 80 ? `${first.slice(0, 79)}…` : first;
	const [last] = visits.flatMap(
		({ notes }) => notes.findLast(({ level }) => level === 'error') ?? [],
	);
	return last?.what ?? 'A problem';
}

/**
 * The address of a new issue that is filled in with the report, not longer than `most`. Where the log is too long for
 * that its last lines go along (`isWhole` is false then), and none where the person has written that much.
 */
export function issueAddress(
	page: string,
	title: string,
	report: Report,
	most: number,
): { address: string; isWhole: boolean } {
	const addressOf = (log: string) =>
		`${page}?${new URLSearchParams({ title, body: reportText({ ...report, log }) })}`;
	const fits = (address: string) => lengthOf(address) <= most;
	const whole = addressOf(report.log);
	if (fits(whole)) return { address: whole, isWhole: true };
	const lines = report.log.split('\n');
	const last = (many: number) =>
		`(… ${lines.length - many} lines before)\n${lines.slice(-many).join('\n')}`;
	// So many lines go along at least, and so many are too many.
	let [some, many] = [0, lines.length];
	while (many - some > 1) {
		const middle = (some + many) >> 1;
		if (fits(addressOf(last(middle)))) some = middle;
		else many = middle;
	}
	return { address: addressOf(some > 0 ? last(some) : ''), isWhole: false };
}

/** Whoever is not logged in is led by way of another page, in whose address this one is written once more. */
const lengthOf = (address: string): number => encodeURIComponent(address).length;
