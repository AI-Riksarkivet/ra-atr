/**
 * The kinds of tag that a person can give to words, each with its name and its colour: persons, places and dates, and
 * those that they have made themselves, which this browser keeps for all volumes.
 */
import { TAG_KINDS, tagKind } from '@ra-atr/document';
import { t } from '#lib/i18n.svelte.ts';
import { keep, recallJson } from '#lib/kept.ts';

const KEY = 'ra-atr-tag-kinds';

const COLOURS: Readonly<Record<string, string>> = {
	person: 'oklch(0.6 0.15 255)',
	place: 'oklch(0.58 0.13 150)',
	date: 'oklch(0.62 0.14 60)',
};
/** For a person's own: which of them goes by the kind's name, so that it is the same in every volume and browser. */
const HUES = [330, 195, 25, 295, 110];

export function tagColour(kind: string): string {
	if (Object.hasOwn(COLOURS, kind)) return COLOURS[kind];
	const sum = [...kind].reduce((sum, letter) => (31 * sum + letter.codePointAt(0)!) % 9973, 0);
	return `oklch(0.6 0.14 ${HUES[sum % HUES.length]})`;
}

const isGiven = (kind: string): kind is (typeof TAG_KINDS)[number] =>
	TAG_KINDS.some((each) => each === kind);

/** As the person reads it: a kind of their own as they have written it, with a capital. */
export const tagName = (kind: string): string =>
	isGiven(kind) ? t(`tag.${kind}`) : kind.charAt(0).toUpperCase() + kind.slice(1);

/** Those that every edition has first, and then the others by their names. */
export const inTagOrder = (kinds: Iterable<string>): string[] => {
	const all = new Set(kinds);
	const own = [...all].filter((kind) => !isGiven(kind));
	return [...TAG_KINDS.filter((kind) => all.has(kind)), ...own.sort((a, b) => a.localeCompare(b))];
};

/** The kind that somebody means with this name, in their own language too; null where it cannot be one. */
export const kindCalled = (name: string): string | null => {
	const kind = tagKind(name);
	return TAG_KINDS.find((each) => t(`tag.${each}`).toLowerCase() === kind) ?? kind;
};

class OwnKinds {
	#all = $state.raw<readonly string[]>(this.#read());

	get all(): readonly string[] {
		return this.#all;
	}

	/** Have one more. Says which one it is; null where that is no name for one. */
	add(name: string): string | null {
		const kind = kindCalled(name);
		if (kind && !isGiven(kind) && !this.#all.includes(kind)) this.#keep([...this.#all, kind]);
		return kind;
	}

	/** Offer it no longer. Words that are tagged so stay it. */
	remove(kind: string): void {
		this.#keep(this.#all.filter((each) => each !== kind));
	}

	#read(): string[] {
		const kept = recallJson(KEY);
		return Array.isArray(kept) ? kept.flatMap((name) => tagKind(String(name)) ?? []) : [];
	}

	#keep(kinds: readonly string[]): void {
		this.#all = kinds;
		keep(KEY, kinds.length > 0 ? JSON.stringify(kinds) : undefined);
	}
}

export const ownKinds = new OwnKinds();
