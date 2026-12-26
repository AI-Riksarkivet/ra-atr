/**
 * A text that comes in pieces, shown as if it were written by hand. A model writes ten letters or ninety at once, several
 * times a second, or on a slow computer once: shown as they come, the pieces make the text jump. Here it flows, as fast
 * as it comes and a little behind it.
 */

/** How far apart the pieces are taken to come, in milliseconds, until two have. */
const FIRST_GAP = 100;
/** How much the last gap counts, at the least, for what the next one is taken to be. */
const LEARNS = 0.3;
/** What has come is shown over so many gaps: a piece that comes late finds the text still flowing. */
const RESERVE = 2;
/** But in no more milliseconds than this. */
const FURTHEST = 1000;
/** How far the pace goes at once from what it was to what it would have to be: pieces are not all of one length. */
const TURNS = 0.5;
/** Pieces that come closer together than the pictures on a screen are one. */
const AT_ONCE = 16;
/** Where no picture is drawn for so long, nobody sees the text: the window is hidden, or busy with something else. */
const UNSEEN = 250;

/** How many of the letters that have come are to be shown at a time; times in milliseconds, of one clock. */
export class Pace {
	#come = 0;
	#shown = 0;
	/** Letters a millisecond. */
	#speed = 0;
	#gap = FIRST_GAP;
	#gaps = 0;
	#last: number | undefined;
	#now = 0;

	/** So many letters have come by now, in all. */
	come(letters: number, now: number): void {
		this.at(now);
		const gap = now - (this.#last ??= now);
		if (gap >= AT_ONCE) {
			this.#gap += Math.max(LEARNS, 1 / ++this.#gaps) * (gap - this.#gap);
			this.#last = now;
		}
		this.#come = letters;
		// A text can grow shorter: what the model had written a second time is taken away.
		const left = Math.max(0, letters - this.#shown);
		const wanted = left / Math.min(this.#gap * RESERVE, FURTHEST);
		this.#speed += (this.#speed === 0 ? 1 : TURNS) * (wanted - this.#speed);
	}

	at(now: number): number {
		// A picture's time can be from just before a piece came.
		const since = Math.max(0, now - this.#now);
		this.#now += since;
		this.#shown = Math.min(this.#come, this.#shown + this.#speed * since);
		return Math.floor(this.#shown);
	}

	/** All that have come are shown now. */
	catchUp(): void {
		this.#shown = this.#come;
	}
}

/** Shows a text at its pace, with every picture that the browser draws. */
export class Flow {
	/** Called with how many of its letters are to be shown. */
	readonly #show: (letters: number) => void;
	readonly #pace = new Pace();
	readonly #isStill = matchMedia('(prefers-reduced-motion: reduce)').matches;
	#come = 0;
	#shown = 0;
	/** Something has come since it was last shown, if only the end of what is shown already. */
	#isNew = false;
	/** The picture that is waited for, and since when. */
	#next: { frame: number; since: number } | undefined;

	constructor(show: (letters: number) => void) {
		this.#show = show;
	}

	/** So many letters have come, in all. */
	come(letters: number): void {
		const now = performance.now();
		this.#pace.come(letters, now);
		this.#come = letters;
		this.#isNew = true;
		if (this.#isStill || (this.#next && now - this.#next.since > UNSEEN)) this.catchUp();
		else if (!this.#next) this.#wait(now);
	}

	/** Show all that has come. */
	catchUp(): void {
		this.#pace.catchUp();
		this.#to(this.#come);
	}

	/** No more comes: what has is shown at once. */
	end(): void {
		if (this.#next) cancelAnimationFrame(this.#next.frame);
		this.catchUp();
	}

	#wait(since: number): void {
		const frame = requestAnimationFrame((now) => {
			this.#next = undefined;
			this.#to(this.#pace.at(now));
			if (this.#shown < this.#come) this.#wait(now);
		});
		this.#next = { frame, since };
	}

	#to(letters: number): void {
		if (letters === this.#shown && !this.#isNew) return;
		this.#shown = letters;
		this.#isNew = false;
		this.#show(letters);
	}
}
