/**
 * The words that a person has replaced in every text that a model reads from now on, because it always gets them wrong.
 * It is done when a page has been read, as one step to take back, and says on the page how often. Nobody has read these
 * lines: for all else they are as the model left them.
 */
import { keep, recallJson } from '#lib/kept.ts';

export interface OwnWord {
	/** As the model writes it. */
	readonly from: string;
	readonly to: string;
	/** Only with the capitals that it has here: "Berg" is a name, "berg" is a hill. */
	readonly isCaseKept: boolean;
}

const KEY = 'ra-atr-own-words';

const isWord = (one: unknown): one is OwnWord => {
	const { from, to } = Object(one) as Partial<OwnWord>;
	return typeof from === 'string' && typeof to === 'string';
};

function kept(): { isOn: boolean; list: readonly OwnWord[] } {
	const { isOn = true, list } = Object(recallJson(KEY)) as { isOn?: unknown; list?: unknown };
	const words = Array.isArray(list) ? list.filter(isWord) : [];
	return {
		isOn: isOn !== false,
		list: words.map(({ from, to, isCaseKept }) => ({ from, to, isCaseKept: !!isCaseKept })),
	};
}

class OwnWords {
	#kept = $state.raw(kept());
	/** Whether the list is open, from wherever that was asked. */
	isOpen = $state(false);

	get list(): readonly OwnWord[] {
		return this.#kept.list;
	}
	get isOn(): boolean {
		return this.#kept.isOn;
	}
	set isOn(isOn: boolean) {
		this.#set({ ...this.#kept, isOn });
	}

	/** Those that a new text is gone through for. */
	get now(): readonly OwnWord[] {
		return this.isOn ? this.list : [];
	}

	/** The newest first. A word has one replacement: another one takes its place. */
	add(word: OwnWord): void {
		const others = this.list.filter((one) => !isSameWord(one, word));
		this.#set({ isOn: true, list: [word, ...others] });
	}

	remove(word: OwnWord): void {
		this.#set({ ...this.#kept, list: this.list.filter((one) => one !== word) });
	}

	#set(now: { isOn: boolean; list: readonly OwnWord[] }): void {
		this.#kept = now;
		keep(KEY, JSON.stringify(now));
	}
}

const low = (text: string): string => text.toLocaleLowerCase();
const isSameWord = (one: OwnWord, other: OwnWord): boolean =>
	one.isCaseKept && other.isCaseKept ? one.from === other.from : low(one.from) === low(other.from);

export const ownWords = new OwnWords();
