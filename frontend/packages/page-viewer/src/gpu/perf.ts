/**
 * The performance readout every canvas reports through (#51, #62): opt-in by `perf=1` in the address, and nothing at
 * all without it.
 *
 * **Opt-in.** `startPerf` reads the address once, when the app starts (`hooks.client.ts`): `perf=1` turns the readout
 * on and `perf=0` off, and either is kept in this tab's sessionStorage, so the readout survives the sign-in round trip
 * (which lands the app on the issuer's callback, an address without the parameter) and in-app navigation, and a new tab
 * starts without it. `perf` is not part of a dataset's link (`#lib/dock/link.ts` leaves it as a page parameter of its
 * own) and never of a saved view.
 *
 * **Zero cost when off.** `perfMeter` and `perfOpen` answer null and `perfWorkBegan` a negative, so a canvas holds no
 * meter and its every call is `meter?.…`: one null check, its arguments never evaluated, no timer, no allocation, no
 * observer, no timestamp query, no DOM. The app's GPU device is requested exactly as without it (`core/host.ts`
 * asks for `timestamp-query` only when this is on), and none of its methods is covered.
 *
 * **What is measured.**
 * - Each canvas's frames, in the same six phases on every canvas, by one wrapper (`frame.ts`): wait, prepare, upload,
 *   encode, GPU and done, with what was drawn, the rebuilds and the stalls (a frame whose CPU time was over 16.7 ms).
 * - Spans, which are not frames: opening an item (`OpenSpan`: the label table arrived, its columns read, the first
 *   frame submitted, fills ready, masks ready, settled) and an edit (a pointer-up to the submission of the frame that
 *   rebuilt for it). Each is also a User Timing measure (`workbench.open: …`, `workbench.edit`), so a DevTools trace
 *   shows it on its timeline.
 * - Work done off the frame, each kind with a count and a duration: image decodes, worker jobs, tile fetches.
 * - Long animation frames: the browser's own `long-animation-frame` entries with the scripts behind each, which it
 *   reports from 50 ms. A canvas's stall is given the scripts of the entries that overlap it.
 * - The intervals between animation frames, read by a loop of its own while the readout is on. On a display they
 *   follow its refresh, so one over one and a half times the usual interval is a refresh missed; a missed refresh
 *   that overlaps no stall and no long animation frame was not the main thread's doing.
 */
import {
	FrameMeter,
	type CanvasReading,
	type FrameCost,
	type MeterHost,
	type Stall,
} from './frame.ts';
import {
	distribution,
	MISSED_FACTOR,
	refreshes,
	Ring,
	WINDOW,
	type Distribution,
} from './perf-stats.ts';

export type { CanvasReading, FrameMeter } from './frame.ts';

const STORAGE_KEY = 'workbench.perf';

let enabled = false;

/** The kinds of work done off the frame. */
export type WorkKind = 'imageDecodes' | 'workerJobs' | 'tileFetches';

/** What the page keeps while the readout is on. */
interface PageState {
	live: Set<FrameMeter>;
	opens: OpenSpan[];
	edits: SpanReading[];
	work: Record<WorkKind, Ring>;
	workCounts: Record<WorkKind, number>;
	longFrames: LongFrameReading[];
	longFrameCount: number;
	longFramesSupported: boolean;
	intervals: Ring;
	/** The intervals between animation frames, as [from, until], for setting beside the stalls. */
	longIntervals: [number, number][];
}

/** The page's state: made when the readout is switched on, and never while it is off. */
let state: PageState | null = null;

/** Read the readout's switch from the address the app started at, or from this tab's earlier choice. */
export function startPerf(url: URL): void {
	const asked = url.searchParams.get('perf');
	try {
		if (asked === '1') sessionStorage.setItem(STORAGE_KEY, '1');
		else if (asked === '0') sessionStorage.removeItem(STORAGE_KEY);
		enabled = asked === '1' || (asked !== '0' && sessionStorage.getItem(STORAGE_KEY) === '1');
	} catch {
		// Storage refused (a private window, blocked site data): the address alone decides.
		enabled = asked === '1';
	}
	if (enabled) state ??= watchPage();
}

/** Turn the readout on or off while the app runs: for the canvases that are made from now on. */
export function showPerf(on: boolean): void {
	enabled = on;
	try {
		if (on) sessionStorage.setItem(STORAGE_KEY, '1');
		else sessionStorage.removeItem(STORAGE_KEY);
	} catch {
		// Storage refused: until the page is left.
	}
	state = on ? (state ?? watchPage()) : null;
}

/** Whether the readout is on. */
export function perfEnabled(): boolean {
	return enabled;
}

/** A script the browser names behind a long animation frame. */
export interface ScriptReading {
	invoker: string;
	sourceURL: string;
	sourceFunctionName: string;
	durationMs: number;
}

/** One `long-animation-frame` entry. `at` is on `performance.now()`'s clock. */
export interface LongFrameReading {
	at: number;
	durationMs: number;
	blockingMs: number;
	/** From the frame's start to its rendering update (the animation-frame callbacks, style and layout, paint); null
	 *  for a frame that had none. What is neither before it nor a script ran in the rendering update itself. */
	beforeRenderingMs: number | null;
	scripts: ScriptReading[];
}

/** A span: its marks in the order they were reached, each in milliseconds from the span's start. */
export interface SpanReading {
	canvas: string;
	/** When it started, on `performance.now()`'s clock. */
	at: number;
	marks: { name: string; ms: number }[];
	/** An open: whether it reached `settled`. An edit: true. */
	complete: boolean;
	/** An edit: the cost of the frame that was submitted for it. */
	frame: FrameCost | null;
}

/** One kind of work done off the frame. */
export interface WorkReading {
	count: number;
	ms: Distribution | null;
}

/** A canvas's stall, with the scripts of the long animation frames that overlap it: null when none does (the browser
 *  reports none under 50 ms). */
export type StallReading = Stall & { scripts: ScriptReading[] | null };

/** A canvas's reading as "Copy readings" copies it. */
export type CopiedCanvas = Omit<CanvasReading, 'stalls'> & {
	stalls: { about: string; count: number; recent: StallReading[] };
};

/** Every reading of the page, as "Copy readings" copies it. */
export interface PageReadings {
	taken: string;
	commit: string | null;
	commitNote: string | null;
	userAgent: string;
	devicePixelRatio: number;
	/** How many frames each distribution is over, at most. */
	window: number;
	canvases: CopiedCanvas[];
	spans: { about: string; open: SpanReading[]; edit: SpanReading[] };
	offFrame: {
		about: string;
		imageDecodes: WorkReading;
		workerJobs: WorkReading;
		tileFetches: WorkReading;
	};
	longAnimationFrames: {
		about: string;
		/** Whether this browser reports them at all. */
		supported: boolean;
		count: number;
		recent: LongFrameReading[];
	};
	animationFrames: {
		about: string;
		intervalMs: Distribution | null;
		/** The usual interval: the display's refresh, on a display. */
		refreshMs: number | null;
		/** The intervals in the window that skipped a refresh, and of those, the ones that overlap a canvas's stall or a
		 *  long animation frame. */
		missed: number | null;
		missedDuringStall: number | null;
	};
}

const STALLS =
	'a frame whose CPU time (prepare + upload + encode) was over 16.7 ms held the main thread past a 60 Hz refresh: a main-thread stall, not a missed refresh (animationFrames tells those). The latest 16 are given, each with its phases and the scripts of the long animation frames that overlap it; scripts is null when none does, since the browser reports a long animation frame only from 50 ms';
const SPANS =
	'not frames: an open runs from the label table’s bytes arriving to the canvas settled, through its marks; an edit from a pointer-up on the canvas (the event’s own time) to the submission of the frame that rebuilt for what that release changed, with that frame’s cost; a rebuild for any other cause (a key, a reload, a playhead, a moved view) is no edit. The first frame draws the picture and every outline; the polygon fills are cut in a task after it and are ready with the frame that draws them';
const OFF_FRAME =
	'work done off the frame, each kind with how many and how long each took from its start to its result: image decodes (createImageBitmap of a picture, an atlas picture), worker jobs (a batch of brush masks painted), tile fetches (an atlas picture’s download)';
const LONG_FRAMES =
	'the browser’s long-animation-frame entries (it reports a frame from 50 ms), each with the scripts behind it';
const ANIMATION_FRAMES =
	'the intervals between animation frames (requestAnimationFrame), read by a loop of its own while the readout is on. On a display they follow its refresh, so an interval over 1.5 times the usual one missed a refresh; one that overlaps no stall and no long animation frame was not the main thread’s doing. A headless browser has no display: its intervals are the browser’s own pacing';

/** How many spans of a kind and how many long animation frames the page keeps. */
const SPANS_KEPT = 20;
const LONG_FRAMES_KEPT = 50;
/** An interval longer than this is a tab that was hidden, not a frame that was late. */
const HIDDEN_MS = 1000;

/** The `long-animation-frame` entry and its scripts, as the browser types neither yet. */
interface LongFrameEntry extends PerformanceEntry {
	blockingDuration: number;
	renderStart: number;
	scripts: {
		invoker: string;
		sourceURL: string;
		sourceFunctionName: string;
		duration: number;
	}[];
}

/** Make the page's state and start its observers: the long animation frames and the intervals between animation
 *  frames. */
function watchPage(): PageState {
	const made: PageState = {
		live: new Set(),
		opens: [],
		edits: [],
		work: { imageDecodes: new Ring(), workerJobs: new Ring(), tileFetches: new Ring() },
		workCounts: { imageDecodes: 0, workerJobs: 0, tileFetches: 0 },
		longFrames: [],
		longFrameCount: 0,
		longFramesSupported:
			PerformanceObserver.supportedEntryTypes?.includes('long-animation-frame') ?? false,
		intervals: new Ring(),
		longIntervals: [],
	};
	let observer: PerformanceObserver | undefined;
	if (made.longFramesSupported) {
		observer = new PerformanceObserver((list) => {
			for (const entry of list.getEntries() as LongFrameEntry[]) {
				made.longFrameCount += 1;
				made.longFrames.push({
					at: entry.startTime,
					durationMs: entry.duration,
					blockingMs: entry.blockingDuration,
					beforeRenderingMs: entry.renderStart > 0 ? entry.renderStart - entry.startTime : null,
					scripts: entry.scripts.map((script) => ({
						invoker: script.invoker,
						sourceURL: script.sourceURL,
						sourceFunctionName: script.sourceFunctionName,
						durationMs: script.duration,
					})),
				});
				if (made.longFrames.length > LONG_FRAMES_KEPT) made.longFrames.shift();
			}
		});
		observer.observe({ type: 'long-animation-frame', buffered: true });
	}
	let last = -1;
	const each = (now: number): void => {
		if (state !== made) {
			observer?.disconnect();
			return;
		}
		if (last >= 0 && now - last < HIDDEN_MS) {
			made.intervals.push(now - last);
			made.longIntervals.push([last, now]);
			if (made.longIntervals.length > WINDOW) made.longIntervals.shift();
		}
		last = now;
		// oxlint-disable-next-line no-restricted-globals -- the readings are the page's: the intervals between its own frames
		requestAnimationFrame(each);
	};
	// oxlint-disable-next-line no-restricted-globals -- the readings are the page's: the intervals between its own frames
	requestAnimationFrame(each);
	return made;
}

const overlaps = (a0: number, a1: number, b0: number, b1: number): boolean => a0 < b1 && b0 < a1;

const host: MeterHost = {
	edited(canvas, from, submitted, frame) {
		performance.measure('workbench.edit', { start: from, end: submitted });
		const edits = state?.edits;
		if (!edits) return;
		edits.push({
			canvas,
			at: from,
			marks: [
				{ name: 'pointer-up', ms: 0 },
				{ name: 'frame submitted', ms: submitted - from },
			],
			complete: true,
			frame,
		});
		if (edits.length > SPANS_KEPT) edits.shift();
	},
	disposed(meter) {
		state?.live.delete(meter);
	},
};

/** A meter for the canvas `name` while the readout is on; null, and nothing made, while it is off. `rebuilds`: the
 *  canvas counts the frames it builds its geometry again for, from its first. */
export function perfMeter(
	name: string,
	{ rebuilds = false }: { rebuilds?: boolean } = {},
): FrameMeter | null {
	if (state === null) return null;
	const meter = new FrameMeter(name, host, rebuilds);
	state.live.add(meter);
	return meter;
}

/** The marks of an item's opening, in the order a canvas reaches them. */
export type OpenMark =
	| 'columns read'
	| 'first frame submitted'
	| 'fills ready'
	| 'masks ready'
	| 'settled';

/** One opening of an item on a canvas: started when its label table's bytes arrive, marked as the canvas gets on, and
 *  complete at `settled`. A mark is kept the first time it is reached. */
export class OpenSpan {
	#at = -1;
	readonly #marks: { name: string; ms: number }[] = [];

	constructor(readonly canvas: string) {}

	/** The label table's bytes arrived: the span starts. */
	arrived(at: number = performance.now()): void {
		if (this.#at >= 0) return;
		this.#at = at;
		this.#marks.push({ name: 'label table arrived', ms: 0 });
		const opens = state?.opens;
		if (!opens) return;
		opens.push(this);
		if (opens.length > SPANS_KEPT) opens.shift();
	}

	has(name: OpenMark): boolean {
		return this.#marks.some((mark) => mark.name === name);
	}

	mark(name: OpenMark, at: number = performance.now()): void {
		if (this.#at < 0 || this.has(name)) return;
		this.#marks.push({ name, ms: at - this.#at });
		performance.measure(`workbench.open: ${name}`, { start: this.#at, end: at });
	}

	reading(): SpanReading {
		return {
			canvas: this.canvas,
			at: this.#at,
			marks: this.#marks.map((mark) => ({ ...mark })),
			complete: this.has('settled'),
			frame: null,
		};
	}
}

/** A span for an item opening on the canvas `name` while the readout is on; null while it is off. */
export function perfOpen(name: string): OpenSpan | null {
	return enabled ? new OpenSpan(name) : null;
}

/** When a piece of off-frame work begins, for `perfWorked`; negative, and nothing read, while the readout is off. */
export function perfWorkBegan(): number {
	return enabled ? performance.now() : -1;
}

/** A piece of off-frame work of `kind`, begun at `began` (`perfWorkBegan`), has its result. */
export function perfWorked(kind: WorkKind, began: number): void {
	if (began < 0 || state === null) return;
	state.workCounts[kind] += 1;
	state.work[kind].push(performance.now() - began);
}

/** Every canvas's readings on the page, with the page's own and the browser's; null while the readout is off. */
export function pageReadings(): PageReadings | null {
	if (state === null) return null;
	const { live, opens, edits, work, workCounts, longFrames, intervals, longIntervals } = state;
	const now = performance.now();
	const canvases = [...live].map((meter) => meter.reading(now));
	const stalls = [...live].flatMap((meter) => meter.stallWindows());
	const pace = refreshes(intervals.toArray());
	const late =
		pace === null
			? []
			: longIntervals.filter(([from, until]) => until - from > MISSED_FACTOR * pace.refreshMs);
	const stalled = ([from, until]: [number, number]): boolean =>
		stalls.some(([at, to]) => overlaps(from, until, at, to)) ||
		longFrames.some((frame) => overlaps(from, until, frame.at, frame.at + frame.durationMs));
	const reading = (kind: WorkKind): WorkReading => ({
		count: workCounts[kind],
		ms: distribution(work[kind].toArray()),
	});
	return {
		taken: new Date().toISOString(),
		commit: null,
		commitNote: 'the build does not carry its commit',
		userAgent: navigator.userAgent,
		// oxlint-disable-next-line no-restricted-properties -- the readings are the page's: its ratio, beside its window's size
		devicePixelRatio: window.devicePixelRatio,
		window: WINDOW,
		canvases: canvases.map((canvas) => ({
			...canvas,
			stalls: {
				about: STALLS,
				count: canvas.stalls.count,
				recent: canvas.stalls.recent.map((stall) => {
					const behind = longFrames.filter((frame) =>
						overlaps(stall.at, stall.until, frame.at, frame.at + frame.durationMs),
					);
					return {
						...stall,
						scripts: behind.length > 0 ? behind.flatMap((frame) => frame.scripts) : null,
					};
				}),
			},
		})),
		spans: {
			about: SPANS,
			open: opens.map((span) => span.reading()),
			edit: edits.map((span) => ({ ...span })),
		},
		offFrame: {
			about: OFF_FRAME,
			imageDecodes: reading('imageDecodes'),
			workerJobs: reading('workerJobs'),
			tileFetches: reading('tileFetches'),
		},
		longAnimationFrames: {
			about: LONG_FRAMES,
			supported: state.longFramesSupported,
			count: state.longFrameCount,
			recent: longFrames.map((frame) => ({ ...frame })),
		},
		animationFrames: {
			about: ANIMATION_FRAMES,
			intervalMs: distribution(intervals.toArray()),
			refreshMs: pace?.refreshMs ?? null,
			missed: pace?.missed ?? null,
			missedDuringStall: pace === null ? null : late.filter(stalled).length,
		},
	};
}
