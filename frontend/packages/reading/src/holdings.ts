/**
 * What Riksarkivet has pictures of, to be looked through: by subject and by time, archive by archive, down to the single
 * volume. Its picture server tells it as IIIF collections (https://iiif.io/api/presentation/3.0/#51-collection).
 */
import { ArchiveError, IIIF_BASE, pictureIdIn } from './archive.ts';

export type Holding =
	/** It holds others; `id` is what to ask for next. */
	| { kind: 'collection'; id: string; name: string }
	/** `id`: its pictures', by which it is opened. */
	| { kind: 'volume'; id: string; name: string; date?: string; note?: string };

/** Where one begins. */
export const ALL_HOLDINGS = 'riksarkivet';

/** Mostly it answers at once, but a list that nobody has asked for lately can take it many seconds to put together. */
const PATIENCE = 30_000;

const COLLECTIONS = `${IIIF_BASE}/collection/`;

interface Item {
	id?: unknown;
	type?: unknown;
	label?: Partial<Record<string, string[]>>;
}

const wordsOf = ({ label = {} }: Item, language: string): string =>
	[label[language], label.sv, ...Object.values(label)]
		.find((words) => words?.length)?.[0]
		?.replace(/\s+/g, ' ')
		.trim() ?? '';

/** `1 (1650-1683) - A0067370 - Nr 174. Bergtingsprotokoll`: its number, its years, its pictures' id, and a note. */
const VOLUME = /^(.*?)(?: \(([^()]*)\))? - ([A-Z]\d{5,}|\d{8})(?: - (.*))?$/i;

function holdingOf(item: Item, language: string): Holding | null {
	if (typeof item?.id !== 'string') return null;
	const words = wordsOf(item, language);
	if (item.type === 'Collection' && item.id.startsWith(COLLECTIONS)) {
		const id = item.id.slice(COLLECTIONS.length);
		return { kind: 'collection', id, name: words || id };
	}
	const picture = item.type === 'Manifest' && item.id.startsWith(IIIF_BASE) && pictureIdIn(item.id);
	if (!picture) return null;
	const [, name = words, date, , note] = VOLUME.exec(words) ?? [];
	return {
		kind: 'volume',
		id: picture.id,
		name: name || picture.id,
		...(date && { date: date.replace(/(\d)\s*-\s*(?=\d)/g, '$1–') }),
		...(note && { note }),
	};
}

/**
 * What is in that collection, in the archive's order; most of it has a name in Swedish alone. Rejects with an `ArchiveError` where the archive
 * does not tell.
 */
export async function holdingsIn(id: string, language = 'sv'): Promise<Holding[]> {
	try {
		const res = await fetch(COLLECTIONS + encodeURI(decodeURI(id)), {
			signal: AbortSignal.timeout(PATIENCE),
		});
		if (!res.ok) throw new Error(`HTTP ${res.status}`);
		const { items = [] } = (await res.json()) as { items?: Item[] };
		return items.flatMap((item) => holdingOf(item, language) ?? []);
	} catch (cause) {
		throw new ArchiveError('pictures', id, { cause });
	}
}
