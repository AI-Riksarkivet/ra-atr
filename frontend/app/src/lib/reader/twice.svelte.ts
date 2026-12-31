/** Whether a page that was not read in full is read a second time by itself (`again.ts`). */
import { keep, recall } from '#lib/kept.ts';

const KEY = 'ra-atr-read-twice';

class Twice {
	#wanted = $state(recall(KEY) !== 'no');

	get wanted(): boolean {
		return this.#wanted;
	}
	set wanted(wanted: boolean) {
		this.#wanted = wanted;
		keep(KEY, wanted ? undefined : 'no');
	}
}

export const twice = new Twice();
