import { afterEach, describe, expect, it, vi } from 'vitest';
import { ArchiveError } from './archive.ts';
import { ALL_HOLDINGS, holdingsIn } from './holdings.ts';

const answer = (items: unknown[], status = 200) =>
	vi.stubGlobal(
		'fetch',
		vi.fn(async () => Response.json({ type: 'Collection', items }, { status })),
	);
const collection = (id: string, sv: string) => ({
	id: `https://lbiiif.riksarkivet.se/collection/${id}`,
	type: 'Collection',
	label: { sv: [sv] },
});
const manifest = (id: string, sv: string) => ({
	id: `https://lbiiif.riksarkivet.se/arkis!${id}/manifest`,
	type: 'Manifest',
	label: { sv: [sv] },
});

afterEach(() => vi.unstubAllGlobals());

describe('what the archive holds', () => {
	it('is a list of collections to go into, and of volumes with what is said of each', async () => {
		answer([
			collection('arkiv/abc', 'Nedre  Borgrätten'),
			manifest(
				'A0067370',
				'1 (1650-1683) - A0067370 - Nr 174. Bergtingsprotokoll - liksom följande.',
			),
			manifest('A0032000', '2 (1801-1807) - A0032000'),
			manifest('00113203', 'Stockholms karta'),
		]);
		expect(await holdingsIn(ALL_HOLDINGS)).toEqual([
			{ kind: 'collection', id: 'arkiv/abc', name: 'Nedre Borgrätten' },
			{
				kind: 'volume',
				id: 'A0067370',
				name: '1',
				date: '1650–1683',
				note: 'Nr 174. Bergtingsprotokoll - liksom följande.',
			},
			{ kind: 'volume', id: 'A0032000', name: '2', date: '1801–1807' },
			{ kind: 'volume', id: '00113203', name: 'Stockholms karta' },
		]);
	});

	it('is asked for by an address with letters of its own', async () => {
		answer([]);
		expect(await holdingsIn('domstolsarkiv/Blekinge län')).toEqual([]);
		expect(vi.mocked(fetch).mock.calls[0]![0]).toBe(
			'https://lbiiif.riksarkivet.se/collection/domstolsarkiv/Blekinge%20l%C3%A4n',
		);
	});

	it('leaves out what is neither, and what lies on another server', async () => {
		answer([
			{ id: 'https://example.org/collection/x', type: 'Collection', label: { sv: ['Fel'] } },
			{ id: 'https://lbiiif.riksarkivet.se/collection/y', type: 'Range', label: { sv: ['Fel'] } },
			{ type: 'Manifest' },
			null,
		]);
		expect(await holdingsIn(ALL_HOLDINGS)).toEqual([]);
	});

	it.each([
		['does not answer', () => vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError()))],
		['has too much to do', () => answer([], 503)],
		['has no such list', () => answer([], 404)],
		[
			'says something else',
			() => vi.stubGlobal('fetch', async () => new Response('<html>', { status: 200 })),
		],
	])('is told as an error of the archive where it %s', async (_, stub) => {
		stub();
		await expect(holdingsIn(ALL_HOLDINGS)).rejects.toBeInstanceOf(ArchiveError);
	});
});
