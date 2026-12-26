/**
 * The arithmetic of the performance readout (`perf.ts`), kept pure so its branches are tested without a GPU: a rolling
 * window of the last `WINDOW` samples, its distribution, and the rate frames are produced at.
 *
 * Percentiles are nearest-rank (the smallest sample with at least p% of the window at or below it), so every number
 * the readout shows is a frame that really took that long, never an interpolation between two.
 */

/** How many samples the window holds: about four seconds of frames at 60 a second. */
export const WINDOW = 240;

/** A frame over this many milliseconds missed a 60 Hz display's next refresh. */
const BUDGET_60 = 1000 / 60;
/** A frame over this many milliseconds missed a 30 Hz pace. */
const BUDGET_30 = 1000 / 30;

/** How long after its last frame a canvas still counts as producing frames, for the rate. */
const RATE_SPAN_MS = 1000;

/** The last `capacity` values pushed, kept in a ring allocated once: a push allocates nothing. */
export class Ring {
	readonly values: Float64Array;
	#next = 0;
	#size = 0;

	constructor(readonly capacity: number = WINDOW) {
		this.values = new Float64Array(capacity);
	}

	push(value: number): void {
		this.values[this.#next] = value;
		this.#next = (this.#next + 1) % this.capacity;
		if (this.#size < this.capacity) this.#size += 1;
	}

	/** How many values the ring holds, at most its capacity. */
	get size(): number {
		return this.#size;
	}

	/** The values held, oldest first (a copy). */
	toArray(): number[] {
		const out: number[] = [];
		const start = this.#size < this.capacity ? 0 : this.#next;
		for (let i = 0; i < this.#size; i += 1) out.push(this.values[(start + i) % this.capacity]!);
		return out;
	}

	clear(): void {
		this.#next = 0;
		this.#size = 0;
	}
}

/** A window's distribution, in milliseconds. */
export interface Distribution {
	/** How many samples it is over. */
	count: number;
	median: number;
	p95: number;
	p99: number;
	max: number;
	/** How many samples were over `BUDGET_60` and over `BUDGET_30`. */
	over16: number;
	over33: number;
}

/** The nearest-rank `p`th percentile of `sorted` (ascending, not empty). */
function rank(sorted: readonly number[], p: number): number {
	const index = Math.max(0, Math.ceil((p / 100) * sorted.length) - 1);
	return sorted[Math.min(index, sorted.length - 1)]!;
}

/** The distribution of `samples`; null when there are none, so an idle canvas shows no numbers rather than zeros. */
export function distribution(samples: readonly number[]): Distribution | null {
	const finite = samples.filter((v) => Number.isFinite(v) && v >= 0);
	if (finite.length === 0) return null;
	const sorted = finite.toSorted((a, b) => a - b);
	return {
		count: sorted.length,
		median: rank(sorted, 50),
		p95: rank(sorted, 95),
		p99: rank(sorted, 99),
		max: sorted[sorted.length - 1]!,
		over16: sorted.filter((v) => v > BUDGET_60).length,
		over33: sorted.filter((v) => v > BUDGET_30).length,
	};
}

/**
 * Frames a second while frames are being produced: over the frames begun within `RATE_SPAN_MS` of the newest, how
 * many began per second between the first and the newest. Null when the canvas is idle (its newest frame began longer
 * than `RATE_SPAN_MS` before `now`) or when one frame alone gives no interval. These canvases draw on demand, so a
 * still canvas produces no frames and has no rate, which is not a rate of zero.
 */
export function frameRate(starts: readonly number[], now: number): number | null {
	if (starts.length < 2) return null;
	const newest = Math.max(...starts);
	if (now - newest > RATE_SPAN_MS) return null;
	const recent = starts.filter((t) => newest - t <= RATE_SPAN_MS);
	if (recent.length < 2) return null;
	const span = newest - Math.min(...recent);
	return span > 0 ? ((recent.length - 1) * 1000) / span : null;
}

/** A window of counts (upload calls, bytes) a frame: how many frames, their sum, and the nearest-rank spread. */
export interface Tally {
	count: number;
	total: number;
	median: number;
	p95: number;
	max: number;
}

/** The tally of `samples`; null when there are none. */
export function tally(samples: readonly number[]): Tally | null {
	const finite = samples.filter((v) => Number.isFinite(v) && v >= 0);
	if (finite.length === 0) return null;
	const sorted = finite.toSorted((a, b) => a - b);
	return {
		count: sorted.length,
		total: sorted.reduce((sum, v) => sum + v, 0),
		median: rank(sorted, 50),
		p95: rank(sorted, 95),
		max: sorted[sorted.length - 1]!,
	};
}

/** The smallest step between two different values among `samples`: what a clock that rounds its readings cannot go
 *  below. Null when fewer than two different values are held. */
export function smallestStep(samples: readonly number[]): number | null {
	const sorted = [...new Set(samples.filter((v) => Number.isFinite(v)))].toSorted((a, b) => a - b);
	let step: number | null = null;
	for (let i = 1; i < sorted.length; i += 1) {
		const gap = sorted[i]! - sorted[i - 1]!;
		if (step === null || gap < step) step = gap;
	}
	return step;
}

/** An interval between two animation frames this many times the usual one skipped a refresh. */
export const MISSED_FACTOR = 1.5;

/** What the intervals between animation frames say of the display's pace. */
export interface Refreshes {
	/** The usual interval: the median, which a display's refresh sets while most frames are on time. */
	refreshMs: number;
	/** The intervals over `MISSED_FACTOR` times that: a refresh, or several, went by with no frame. */
	missed: number;
}

/** The pace of `intervals` (milliseconds between animation frames) and how many of them missed a refresh; null when
 *  there are none. */
export function refreshes(intervals: readonly number[]): Refreshes | null {
	const finite = intervals.filter((v) => Number.isFinite(v) && v > 0);
	if (finite.length === 0) return null;
	const refreshMs = rank(
		finite.toSorted((a, b) => a - b),
		50,
	);
	return { refreshMs, missed: finite.filter((v) => v > MISSED_FACTOR * refreshMs).length };
}

/** A frame whose CPU work took over this many milliseconds held the main thread past a 60 Hz refresh: a stall. */
export const STALL_MS = BUDGET_60;
