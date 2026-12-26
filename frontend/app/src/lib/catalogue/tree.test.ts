import { expect, it } from 'vitest';
import type { CatalogResult } from '#lib/api.ts';
import { fondsOf } from './tree.ts';

const volume = (reference: string, fonds: string, series: string): CatalogResult => ({
	reference_code: reference,
	archive_code: 'SE/RA',
	fonds_title: fonds,
	fonds_description: '',
	creator: '',
	series_title: series,
	volume_id: reference.split('/').at(-1)!,
	date_text: '',
	description: '',
});

it('puts volumes under their series and fonds, in the order they were found', () => {
	const tree = fondsOf([
		volume('SE/1/A/1', 'Kommerskollegium', 'A'),
		volume('SE/2/B/1', 'Svea hovrätt', 'B'),
		volume('SE/1/A/2', 'Kommerskollegium', 'A'),
		volume('SE/1/C/1', 'Kommerskollegium', ''),
	]);
	expect(tree.map(({ title, volumes }) => [title, volumes])).toEqual([
		['Kommerskollegium', 3],
		['Svea hovrätt', 1],
	]);
	expect(tree[0].series.map(({ title, volumes }) => [title, volumes.length])).toEqual([
		['A', 2],
		['', 1],
	]);
});

it('names a volume without a fonds by its reference code', () => {
	expect(fondsOf([volume('SE/9/1', '', '')])[0].title).toBe('SE/9/1');
});
