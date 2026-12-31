/**
 * What of a note is told to whoever runs the app, and by which names: OpenTelemetry's own where it has one, and else with
 * `ra_atr.` before it. Dashboards and alerts go by these names, so that one which changes here changes there, and in the
 * document (docs/getting-started/telemetry.md).
 */
import { leaving } from '#lib/log/leaving.ts';
import type { Facts, Fault, Level, Name, Note } from '#lib/log/note.ts';

export type Attributes = Readonly<Record<string, string | number>>;

/** Work that took its time. */
export interface Span {
	name: string;
	/** In milliseconds since 1970, as all times here. */
	from: number;
	to: number;
	attributes: Attributes;
	/** What was wrong, where it failed. */
	error?: string;
}

/** What happened at one moment. */
export interface Happening {
	name: string;
	at: number;
	level: Level;
	what: string;
	attributes: Attributes;
}

export interface Signals {
	span?: Span;
	happening?: Happening;
}

/** What each fact is called; null for one that is known of the whole visit already. */
const NAMES: Readonly<Record<keyof Facts, string | null>> = {
	engine: 'ra_atr.engine',
	files: 'ra_atr.file_count',
	gained: 'ra_atr.gained_word_count',
	format: 'ra_atr.export.format',
	imageSeconds: 'ra_atr.model.image_time',
	in: null,
	kind: 'ra_atr.volume.kind',
	lines: 'ra_atr.line_count',
	missing: 'ra_atr.missing_page_count',
	of: 'ra_atr.read.of',
	on: 'ra_atr.device',
	outcome: 'ra_atr.outcome',
	pack: 'ra_atr.model.pack',
	pages: 'ra_atr.page_count',
	places: 'ra_atr.place_count',
	stillSeconds: 'ra_atr.screen.still_time',
	trouble: 'error.type',
	version: null,
	while: 'ra_atr.busy_with',
	worker: 'ra_atr.worker',
};

/** The notes that tell of work, where they say how long it took. */
const WORK: Readonly<Partial<Record<Name, (facts: Facts) => string>>> = {
	'archive.open': () => 'open archive volume',
	'engine.start': () => 'start model',
	'files.open': () => 'open files',
	'page.read': ({ of }) => `read ${of}`,
	'page.tags': () => 'suggest tags',
	'search.meaning': () => 'prepare search by meaning',
	'volume.export': () => 'export pages',
	'volume.replace': () => 'replace words',
	'volume.save': () => 'save volume',
};

const exceptionOf = ({ type, message, stack }: Fault): Attributes => ({
	'exception.type': type,
	'exception.message': message,
	...(stack && { 'exception.stacktrace': stack }),
});

export function signalsOf({
	at,
	level,
	name,
	what,
	facts = {},
	took,
	steps = {},
	fault,
}: Note): Signals {
	const known: Record<string, string | number> = {};
	for (const [fact, value] of Object.entries(facts)) {
		const called = NAMES[fact as keyof Facts];
		if (called) known[called] = value;
	}
	const said = fault && leaving(fault);
	const attributes = { ...known, ...(said && exceptionOf(said)) };
	const happening = { name: `ra_atr.${name}`, at, level, what, attributes };
	const work = WORK[name]?.(facts);
	if (!work || took === undefined) return { happening };

	for (const [step, ms] of Object.entries(steps)) known[`ra_atr.step.${step}`] = ms / 1000;
	const span: Span = { name: work, from: at - took, to: at, attributes: known };
	// That there is no such volume is an answer, and no failure of the app.
	if (said && level !== 'info') span.error = (known['error.type'] ??= said.type) as string;
	// Of work that went well the span says all there is.
	return said ? { span, happening } : { span };
}

const MINUTE = 60_000;
/** So much trouble is told of in a minute. */
const A_MINUTE = 20;

/** Keeps an error that comes many times a second, as one while drawing may, from being told of each time. */
export class Restraint {
	#from = -Infinity;
	#told = 0;
	#leftOut = 0;

	/** How much was left out since the last that was told of; null where this is to be left out, too. */
	next(at: number): number | null {
		if (at - this.#from >= MINUTE) [this.#from, this.#told] = [at, 0];
		if (this.#told === A_MINUTE) {
			this.#leftOut++;
			return null;
		}
		this.#told++;
		const leftOut = this.#leftOut;
		this.#leftOut = 0;
		return leftOut;
	}
}
