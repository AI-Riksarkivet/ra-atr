/** Places the words of a page on its ink: it takes a third of a second, and much of it for the picture. */
import { grayOf, placeOnPage, type Gray, type LineToPlace } from '@ra-atr/reading';
import { watchPromises } from './lib/log/faults.ts';
import { note } from './lib/log/note.ts';

export interface PlacesAsk {
	id: number;
	picture: Blob;
	/** Which picture it is: it is held until another one comes, since a corrected line is placed again. */
	number: number;
	lines: LineToPlace[];
}

export interface PlacesAnswer {
	id: number;
	/** None where it went wrong. */
	places?: ReturnType<typeof placeOnPage>;
}

watchPromises();

let held: { number: number; gray: Promise<Gray> } | null = null;

self.onmessage = async ({ data: { id, number, picture, lines } }: MessageEvent<PlacesAsk>) => {
	const answer = (with_: PlacesAnswer) => self.postMessage(with_);
	try {
		if (held?.number !== number) held = { number, gray: grayOf(picture) };
		answer({ id, places: placeOnPage(await held.gray, lines) });
	} catch (error) {
		held = null;
		note('warning', 'page.words', 'The places of the words were not found', { error });
		answer({ id });
	}
};
