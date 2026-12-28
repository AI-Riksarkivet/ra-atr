/** Where a person was last in each volume, and when: kept from visit to visit, so that they can go on there. */
import { SvelteMap } from 'svelte/reactivity';
import { keep, recallJson } from './kept.ts';

export interface Visit {
	/** In milliseconds since 1970. */
	at: number;
	/** The id of the page that was open last; unset where none has been. */
	page?: string;
}

const VISITS = 'ra-atr-visits';
/** Of so many volumes, those that were open last. */
const MOST = 50;

function isVisit(kept: unknown): kept is [volumeId: string, Visit] {
	if (!Array.isArray(kept) || typeof kept[0] !== 'string') return false;
	const { at, page } = (kept[1] ?? {}) as Partial<Record<keyof Visit, unknown>>;
	return typeof at === 'number' && ['string', 'undefined'].includes(typeof page);
}

/** What was kept, by this window or another one. */
function visits(): [volumeId: string, Visit][] {
	const kept = recallJson(VISITS);
	return Array.isArray(kept) ? kept.filter(isVisit) : [];
}

export class Visits {
	readonly #last = new SvelteMap(visits());
	readonly #isThere: (volumeId: string) => boolean;

	/** `isThere` tells whether there still is such a volume: the visits to it go with it. */
	constructor(isThere: (volumeId: string) => boolean) {
		this.#isThere = isThere;
	}

	of(volumeId: string): Visit | undefined {
		return this.#last.get(volumeId);
	}

	/** The person is in the volume now, on that page of it, or else in its gallery. */
	note(volumeId: string, page?: string): void {
		for (const [id, visit] of visits())
			if (visit.at > (this.of(id)?.at ?? 0)) this.#last.set(id, visit);
		this.#last.set(volumeId, { at: Date.now(), page: page ?? this.of(volumeId)?.page });
		for (const id of this.#last.keys()) if (!this.#isThere(id)) this.#last.delete(id);
		const newest = [...this.#last].sort(([, a], [, b]) => b.at - a.at).slice(0, MOST);
		keep(VISITS, JSON.stringify(newest));
	}
}
