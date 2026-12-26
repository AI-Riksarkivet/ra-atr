/**
 * What the chat's model is told of what a person does here. A chat keeps only what an app has told it last, and gives
 * that to the model with the person's next message: so all of it is told every time.
 */
import type { ContentBlock } from '@modelcontextprotocol/client';
import type { Reading } from '../src/wire.ts';

/** What a person points at. */
export interface Pointed {
	/** Where, what it is, and what it says. */
	readonly text: string;
	/** What it looks like on the page; made only when it is told. */
	readonly picture: (() => Promise<{ mimeType: string; data: string } | null>) | null;
}

/** What a person points at on a page of the reading, said with where that is. */
export function pointedAt(
	{ scan: { name, volume }, pages }: Reading,
	page: number,
	said: string,
	picture: Pointed['picture'],
): Pointed {
	const { side } = pages[page]!;
	const where = [
		...(volume ? [volume.title, `scan ${volume.scan} (${name})`] : [name]),
		...(side ? [`the ${side} page`] : []),
	].join(', ');
	const doubts = said.includes('[?]')
		? '\n\n“[?]” stands behind words that the model that read the page was not sure of.'
		: '';
	return { text: `In the reader (${where}) the user points at ${said}${doubts}`, picture };
}

/** Who goes over the page line by line is not followed: only where they stay. */
const PAUSE_MS = 400;
/** So many characters of what was read here go along with every message: some pages. */
const MOST = 15_000;
/** So many readings are named at most. */
const MOST_READINGS = 20;

const headOf = (text: string): string => text.split('\n', 1)[0]!;

/** What was read here, the latest last: whole as far as there is room, and of those before only what they were. */
export function readHere(texts: readonly string[]): string {
	if (texts.length === 0) return '';
	let room = MOST;
	const told = texts.toReversed().map((text, i) => {
		room -= text.length;
		// The page that is open is told whatever its length.
		return i === 0 || room >= 0 ? text : headOf(text);
	});
	return ['The user has had this read in the reader:', ...told.toReversed()].join('\n\n');
}

export class Telling {
	#tell: (content: ContentBlock[]) => void;
	#read: string[] = [];
	#pointed: Pointed | null = null;
	#round = 0;
	/** Something was told that no longer holds once there is nothing left to tell. */
	#hasTold = false;

	constructor(tell: (content: ContentBlock[]) => void) {
		this.#tell = tell;
	}

	/** The person has had something read here. */
	read(text: string): void {
		const others = this.#read.filter((other) => headOf(other) !== headOf(text));
		this.#read = [...others, text].slice(-MOST_READINGS);
		void this.#soon();
	}

	/** The person points at this, or at nothing any more. */
	point(at: Pointed | null): void {
		if (at?.text === this.#pointed?.text) return;
		this.#pointed = at;
		void this.#soon();
	}

	async #soon(): Promise<void> {
		const round = ++this.#round;
		await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
		if (round !== this.#round) return;
		const pointed = this.#pointed;
		// Without its picture it says still what it is.
		const picture = await pointed?.picture?.().catch(console.warn);
		if (round !== this.#round) return;
		const parts = [
			readHere(this.#read),
			pointed?.text,
			picture && 'The picture shows it on the page.',
		];
		const text = parts.filter(Boolean).join('\n\n');
		if (!text && !this.#hasTold) return;
		this.#hasTold = true;
		this.#tell([
			{ type: 'text', text: text || 'The user points at nothing in the reader any more.' },
			...(picture ? [{ type: 'image' as const, ...picture }] : []),
		]);
	}
}
