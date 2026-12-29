/**
 * The kinds of tag that a person can give to words, each with its name and its colour: persons, places and dates, and
 * those that they have made themselves, which this browser keeps for all volumes.
 */
import { TAG_KINDS, tagKind } from '@ra-atr/document';
import { LEARNED_KINDS } from '@ra-atr/reading';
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

const isGiven = (kind: string): boolean => TAG_KINDS.some((each) => each === kind);
/** Those that have a name in every language: the given, and what the model has learned besides. */
const isNamed = (kind: string): kind is 'person' => LEARNED_KINDS.includes(kind);

/** As the person reads it: a kind of their own as they have written it, with a capital. */
export const tagName = (kind: string): string =>
	isNamed(kind) ? t(`tag.${kind}`) : kind.charAt(0).toUpperCase() + kind.slice(1);

/** Those that every edition has first, and then the others by their names. */
export const inTagOrder = (kinds: Iterable<string>): string[] => {
	const all = new Set(kinds);
	const own = [...all].filter((kind) => !isGiven(kind));
	return [...TAG_KINDS.filter((kind) => all.has(kind)), ...own.sort((a, b) => a.localeCompare(b))];
};

/** The kind that somebody means with this name, in their own language too; null where it cannot be one. */
export const kindCalled = (name: string): string | null => {
	const kind = tagKind(name);
	return LEARNED_KINDS.find((each) => tagName(each).toLowerCase() === kind) ?? kind;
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

const LOOKED_FOR = 'ra-atr-tags-looked-for';

/** The kinds that the model is to look for: at first the given ones. */
class LookedFor {
	#turned = $state.raw<Readonly<Record<string, boolean>>>(this.#read());

	/** Everything that it can be asked for: what it has learned, and the person's own. */
	readonly choices: readonly string[] = $derived.by(() => [
		...LEARNED_KINDS,
		...ownKinds.all.filter((kind) => !LEARNED_KINDS.includes(kind)),
	]);
	readonly chosen: readonly string[] = $derived.by(() => this.choices.filter(this.has));

	has = (kind: string): boolean => this.#turned[kind] ?? isGiven(kind);

	turn(kind: string, on: boolean): void {
		this.#turned = { ...this.#turned, [kind]: on };
		keep(LOOKED_FOR, JSON.stringify(this.#turned));
	}

	#read(): Record<string, boolean> {
		const kept = recallJson(LOOKED_FOR);
		if (typeof kept !== 'object' || !kept) return {};
		return Object.fromEntries(Object.entries(kept).filter(([, on]) => typeof on === 'boolean'));
	}
}

export const lookedFor = new LookedFor();
