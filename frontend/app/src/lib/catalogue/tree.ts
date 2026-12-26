/** What a catalogue search found, as the archive orders it: fonds, their series, and the volumes in those. */
import type { CatalogResult } from '#lib/api.ts';

export interface Series {
	title: string;
	volumes: CatalogResult[];
}

export interface Fonds {
	key: string;
	title: string;
	description: string;
	creator: string;
	archive: string;
	volumes: number;
	series: Series[];
}

export function fondsOf(results: readonly CatalogResult[]): Fonds[] {
	const found = new Map<string, Fonds>();
	for (const volume of results) {
		const key = volume.fonds_title || volume.reference_code;
		const fonds = found.get(key) ?? {
			key,
			title: key,
			description: volume.fonds_description,
			creator: volume.creator,
			archive: volume.archive_code,
			volumes: 0,
			series: [],
		};
		found.set(key, fonds);
		const title = volume.series_title || '';
		let series = fonds.series.find((each) => each.title === title);
		if (!series) fonds.series.push((series = { title, volumes: [] }));
		series.volumes.push(volume);
		fonds.volumes++;
	}
	return [...found.values()];
}
