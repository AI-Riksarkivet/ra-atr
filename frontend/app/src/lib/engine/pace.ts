/** How long a page takes with each model on this computer, learnt from what it has read here. */
import { keep, recallJson } from '#lib/kept.ts';
import type { BrowserEngineId } from './engines.ts';
import type { Place } from './fit.ts';

const PACE = 'ra-atr-pace';
/** What the last page counts for beside all before it. */
const LAST = 0.3;

const known = () => (recallJson(PACE) ?? {}) as Partial<Record<string, unknown>>;
/** What a browser can use today it may not find tomorrow: `page-reader on card`. */
const nameOf = (id: BrowserEngineId, on: Place) => `${id} on ${on}`;

/** In milliseconds; null where it has read none on that. */
export function paceOf(id: BrowserEngineId, on: Place): number | null {
	const ms = known()[nameOf(id, on)];
	return typeof ms === 'number' ? ms : null;
}

export function notePace(id: BrowserEngineId, on: Place, ms: number): void {
	const before = paceOf(id, on) ?? ms;
	const now = Math.round(before + LAST * (ms - before));
	keep(PACE, JSON.stringify({ ...known(), [nameOf(id, on)]: now }));
}
