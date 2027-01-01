/**
 * Moves a view to where it should be, frame by frame. What a person does step by step (a notch of the wheel, a key, a
 * button) is eased: the page sets out at once and slows down as it comes near, and a further step meanwhile goes on from
 * where the last one leads. A page that is let go of while it moves rolls out. What the app shows by itself it flies to.
 */
import type { Point } from '@ra-atr/document';
import { between, flight, isAlike, thrown, type Stage, type View } from './view.ts';

/** What is moved. */
export interface Moved {
	readonly now: View;
	readonly stage: Stage;
	/** Puts the view there, and draws it. */
	place(view: View): void;
}

/** The time in which a step comes two thirds of its way, in milliseconds. */
const STEP_MS = 70;
/** And in which a page follows a hand that moves many of its pixels with each of its own: it glides, and does not jump. */
const STEER_MS = 45;
/** And a page that was let go of. */
const ROLL_MS = 260;
/** A page that has no more than this left to roll, in CSS pixels, seems to stand: who presses on it means a click. */
const STANDS_PX = 8;
/** How long a flight takes, however short it is, for each length of it, and at most. */
const FLIGHT_MS = { least: 200, each: 110, most: 600 };
/** What the first frame counts for: the page sets out with it. */
const FRAME_MS = 1000 / 60;

/** How soon a flight is over that sets out quickly and lands softly: the way of a door with a closer. */
const DAMPING = 7;
const swung = (time: number): number => 1 - (1 + DAMPING * time) * Math.exp(-DAMPING * time);
const landing = (time: number): number => swung(time) / swung(1);

/** What is left of a way after so many milliseconds, of which `within` bring two thirds of it. */
const leftAfter = (since: number, within: number): number =>
	within > 0 ? Math.exp(-since / within) : 0;

export class Motion {
	readonly #moved: Moved;
	#goal: View | null = null;
	#isRolling = false;
	#frame = 0;

	constructor(moved: Moved) {
		this.#moved = moved;
	}

	/** Where the view is going, and where it is when it goes nowhere. A page that rolls can be caught: it is where it is. */
	get goal(): View {
		return (!this.#isRolling && this.#goal) || this.#moved.now;
	}

	/** Whether a page rolls that was let go of, so that one can see it. */
	get isRolling(): boolean {
		const { now, stage } = this.#moved;
		return this.#isRolling && this.#goal !== null && !isAlike(now, this.#goal, stage, STANDS_PX);
	}

	/** To where a step leads. */
	ease(goal: View, within = STEP_MS): void {
		this.#go(goal, (now, since) => between(now, goal, 1 - leftAfter(since, within)));
	}

	/** After a hand that steers from afar. */
	steer(goal: View): void {
		this.ease(goal, STEER_MS);
	}

	/** Lets the page roll out that was let go of at this speed, in CSS pixels a millisecond. */
	roll({ x, y }: Point): void {
		const { now, stage } = this.#moved;
		const goal = thrown(now, stage, { x: x * ROLL_MS, y: y * ROLL_MS });
		// It sets out as fast as it was let go of: where its edge is nearer than it would roll, it brakes harder.
		const within = {
			x: x && (goal.panX - now.panX) / x,
			y: y && (goal.panY - now.panY) / y,
		};
		this.#go(goal, ({ panX, panY }, since) => ({
			zoom: goal.zoom,
			panX: goal.panX + (panX - goal.panX) * leftAfter(since, within.x),
			panY: goal.panY + (panY - goal.panY) * leftAfter(since, within.y),
		}));
		this.#isRolling = this.#goal !== null;
	}

	/** To what the app shows. */
	fly(goal: View): void {
		const way = flight(this.#moved.now, goal, this.#moved.stage);
		const { least, each, most } = FLIGHT_MS;
		const takes = Math.min(most, least + each * way.length);
		let passed = 0;
		this.#go(goal, (_, since) => {
			passed += since;
			return passed >= takes ? goal : way.at(landing(passed / takes));
		});
	}

	stop(): void {
		cancelAnimationFrame(this.#frame);
		this.#goal = null;
		this.#isRolling = false;
	}

	/** `next`: the view after so many milliseconds more. */
	#go(goal: View, next: (now: View, since: number) => View): void {
		this.stop();
		if (matchMedia('(prefers-reduced-motion: reduce)').matches) return this.#moved.place(goal);
		this.#goal = goal;
		let last: number | null = null;
		const step = (time: number): void => {
			const view = next(this.#moved.now, last === null ? FRAME_MS : time - last);
			last = time;
			const isThere = isAlike(view, goal, this.#moved.stage);
			if (isThere) this.stop();
			else this.#frame = requestAnimationFrame(step);
			this.#moved.place(isThere ? goal : view);
		};
		this.#frame = requestAnimationFrame(step);
	}
}
