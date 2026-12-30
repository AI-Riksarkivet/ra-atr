/**
 * What this browser keeps for the person from visit to visit, by a name. Where storage is turned off, or full, nothing
 * is kept and nothing fails: a choice then holds until the app is left.
 */
type Where = () => Storage;

const always: Where = () => localStorage;
/** Until the window is closed: it is there after the page was loaded again. */
export const thisVisit: Where = () => sessionStorage;

export function recall(name: string, where = always): string | null {
	try {
		return where().getItem(name);
	} catch {
		return null;
	}
}

/** Something that was kept as JSON; null where it is not. */
export function recallJson(name: string, where = always): unknown {
	try {
		return JSON.parse(recall(name, where) ?? 'null');
	} catch {
		return null;
	}
}

/** The words of a list that was kept as JSON; none where it is no list. */
export const wordsFrom = (kept: unknown): string[] =>
	Array.isArray(kept) ? kept.filter((one) => typeof one === 'string') : [];

let isEmptied = false;
/** From now on this window keeps nothing from visit to visit: all of that is being removed. */
export const keepNothing = (): void => void (isEmptied = true);

/** Without a value, what was kept by that name is forgotten. */
export function keep(name: string, value: string | undefined, where = always): void {
	if (isEmptied) return;
	try {
		if (value) where().setItem(name, value);
		else where().removeItem(name);
	} catch {
		// As said above.
	}
}
