/**
 * Keeps the words of the page that is open on its ink, so that a word of the text can be shown on the page and the
 * other way round, whichever model read it. It is done in a worker, when the page has been read or opened, again for a
 * line that has been corrected, and for every page that is saved as a file with the
 * places of its words or lines.
 */
import { placeOfLine } from '@ra-atr/document';
import { boxed, placeable, type LineToPlace } from '@ra-atr/reading';
import { library } from '#lib/library/library.svelte.ts';
import { frozen } from '#lib/library/plain.ts';
import { overhear } from '#lib/log/note.ts';
import type { ImageDocument, Line } from '#lib/types.ts';
import type { PlacesAnswer, PlacesAsk } from '../../worker-word-places.ts';

type Places = NonNullable<PlacesAnswer['places']>;

const isDone = ({ placed, stale }: Line): boolean => placed === true && !stale;

class WordPlaces {
	#worker: Worker | null = null;
	#asks = new Map<number, (places: Places | null) => void>();
	#count = 0;
	/** The pages it is at work on. */
	#running = new Map<string, Promise<void>>();
	/** The picture that was sent last, and how many went before it. */
	#sent: Blob | null = null;
	#pictures = 0;

	/**
	 * Give the words that have no place on the page theirs; resolves when they have them, or cannot have any. What it reads
	 * of the page is read before it waits.
	 */
	async place(page: ImageDocument): Promise<void> {
		// Asked first, as it is told at once: what is known of the lines takes a while to work out on a long page.
		if (page.lines.every((line) => isDone(line) || !line.complete || line.text === '')) return;
		const running =
			this.#running.get(page.id) ?? this.#place(page).finally(() => this.#running.delete(page.id));
		this.#running.set(page.id, running);
		await running;
	}

	async #place(page: ImageDocument): Promise<void> {
		// A line may be corrected while its words are placed: then once more.
		for (;;) {
			// All of the page's lines are asked for: together they tell how wide this hand writes.
			const lines = placeable(page);
			if (lines.every(({ line }) => isDone(line)) || !library.page(page.id)) return;
			const texts = lines.map(({ line }) => line.text);
			const picture = await library.picture(page);
			const places =
				picture &&
				(await this.#ask(
					picture,
					lines.map(({ known }) => known),
				));
			if (!places) return;
			lines.forEach(({ line, group }, i) => {
				if (isDone(line) || line.text !== texts[i]) return;
				line.words = frozen(boxed(line, places[i]));
				line.placed = true;
				line.stale = undefined;
				// No model has found it: a person has written it.
				const isWritten = !group.reader && line.bbox.confidence === 0;
				const place = isWritten ? placeOfLine(line, group) : null;
				if (place) line.bbox = { ...place, confidence: 0 };
			});
			library.keepFound(page);
		}
	}

	#ask(picture: Blob, lines: LineToPlace[]): Promise<Places | null> {
		const id = this.#count++;
		if (this.#sent !== picture) this.#pictures++;
		this.#sent = picture;
		const number = this.#pictures;
		return new Promise((resolve) => {
			this.#asks.set(id, resolve);
			const ask: PlacesAsk = {
				id,
				number,
				picture,
				lines: $state.snapshot(lines) as LineToPlace[],
			};
			(this.#worker ??= this.#start()).postMessage(ask);
		});
	}

	#start(): Worker {
		const worker = overhear(
			new Worker(new URL('../../worker-word-places.ts', import.meta.url), { type: 'module' }),
			'word places',
		);
		const answer = (id: number, places: Places | null) => {
			this.#asks.get(id)?.(places);
			this.#asks.delete(id);
		};
		worker.onmessage = ({ data: { id, places } }: MessageEvent<PlacesAnswer>) =>
			answer(id, places ?? null);
		// It could not start, or broke: whoever waits is told, and the next ask starts another.
		worker.onerror = () => {
			worker.terminate();
			this.#worker = null;
			for (const id of this.#asks.keys()) answer(id, null);
		};
		return worker;
	}
}

export const wordPlaces = new WordPlaces();
