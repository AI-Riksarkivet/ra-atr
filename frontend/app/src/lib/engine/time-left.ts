/** How long a reading takes still, told from the scans that it has read. */
import { getLocale, t } from '#lib/i18n.svelte.ts';

/** The last ones tell it: those before them may have been of another kind. */
const LAST = 20;
/** So many scans tell it, or fewer that have taken this long, in milliseconds. */
const ENOUGH = 3;
const LONG = 30_000;
/** One that has taken so many times as long as the others, and more than so many milliseconds, is not like them. */
const ODD = 4;
const TOO_LONG = 60_000;

/**
 * In milliseconds; null as long as nobody can know. `took`: what each scan has taken, in the order in which they were
 * read. `spent`: what has gone into the one that is read now, after which `waiting` more are to be read.
 */
export function timeLeft(took: readonly number[], waiting: number, spent: number): number | null {
	if (took.length < ENOUGH && sumOf(took) < LONG) return null;
	// The start of the engine is in the first one.
	const known = took.slice(1).slice(-LAST);
	const each = known.length > 0 ? sumOf(known) / known.length : took[0];
	if (spent > Math.max(TOO_LONG, ODD * each)) return null;
	return each * waiting + Math.max(0, each - spent);
}

const sumOf = (amounts: readonly number[]): number => amounts.reduce((sum, each) => sum + each, 0);

const MINUTE = 60_000;
/** Up to so many minutes it is told in steps of so many: nobody can know it better than that. */
const STEPS = [
	[10, 1],
	[60, 5],
	[180, 10],
	[600, 30],
	[Infinity, 60],
] as const;

/** `about 1 hr 40 min left`. */
export function leftInWords(ms: number): string {
	const time = inWords(ms);
	return time ? t('time.left', { time }) : t('time.moment');
}

/** `1 hr 40 min`; null for less than a minute. */
export function inWords(ms: number): string | null {
	const minutes = ms / MINUTE;
	if (minutes < 1) return null;
	const [, step] = STEPS.find(([most]) => minutes <= most)!;
	const rounded = Math.round(minutes / step) * step;
	const [hours, rest] = [Math.floor(rounded / 60), rounded % 60];
	const parts = [hours > 0 && inUnits(hours, 'hour'), rest > 0 && inUnits(rest, 'minute')];
	return parts.filter(Boolean).join(' ');
}

const inUnits = (n: number, unit: 'hour' | 'minute'): string =>
	n.toLocaleString(getLocale(), { style: 'unit', unit, unitDisplay: 'short' });
