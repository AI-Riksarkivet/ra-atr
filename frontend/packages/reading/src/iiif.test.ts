import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	findLibraryVolume,
	isWebAddress,
	LibraryError,
	libraryVolumeOf,
	manifestIn,
	pictureAddress,
	smallAddress,
} from './iiif.ts';

const ADDRESS = 'https://library.example/iiif/1/manifest.json';
const SERVER = 'https://pictures.example/iiif/a1';

/** As e-codices and the Bodleian write them. */
const two = {
	'@context': 'http://iiif.io/api/presentation/2/context.json',
	label: 'Cod. Sang. 390',
	license: 'https://creativecommons.org/licenses/by-nc/4.0/',
	attribution: '<b>e-codices</b> - Virtual Manuscript Library',
	sequences: [
		{
			canvases: [
				{
					label: 'f. 1r',
					width: 600,
					height: 800,
					images: [
						{
							resource: {
								'@id': `${SERVER}/full/full/0/default.jpg`,
								width: 6132,
								height: 8176,
								service: { '@id': `${SERVER}/`, profile: 'http://iiif.io/api/image/2/level2.json' },
							},
						},
					],
				},
			],
		},
	],
};

const page = (body: object) => ({
	type: 'Canvas',
	label: { en: ['Image 1'], sv: ['Bild 1'] },
	width: 1200,
	height: 1800,
	items: [{ type: 'AnnotationPage', items: [{ type: 'Annotation', body }] }],
});
const three = (...items: object[]) => ({
	type: 'Manifest',
	label: { none: ['A book'] },
	rights: 'http://rightsstatements.org/vocab/NoC-NC/1.0/',
	requiredStatement: { label: { en: ['Credit'] }, value: { en: ['A library'] } },
	items,
});

describe('a manifest', () => {
	it('of version 2 is a volume', () => {
		expect(libraryVolumeOf(ADDRESS, two)).toEqual({
			address: ADDRESS,
			title: 'Cod. Sang. 390',
			rights: 'https://creativecommons.org/licenses/by-nc/4.0/',
			credit: 'e-codices - Virtual Manuscript Library',
			pages: [
				{
					number: 1,
					label: 'f. 1r',
					size: { width: 6132, height: 8176 },
					image: `${SERVER}/full/full/0/default.jpg`,
					service: SERVER,
					largest: 'full',
				},
			],
		});
	});

	it('of version 3 is one, with a picture that no server scales', () => {
		const volume = libraryVolumeOf(ADDRESS, three(page({ id: 'http://x.example/1.png' })));
		expect(volume).toMatchObject({ title: 'A book', credit: 'A library' });
		expect(volume?.rights).toBe('https://rightsstatements.org/vocab/NoC-NC/1.0/');
		expect(volume?.pages).toEqual([
			{
				number: 1,
				label: 'Image 1',
				size: { width: 1200, height: 1800 },
				image: 'https://x.example/1.png',
			},
		]);
	});

	it('is given in the language that is asked for, where it has that', () => {
		const labels = (language: string) =>
			[
				three(page({ id: 'https://x.example/1.png' })),
				{ ...two, label: ['en', 'sv'].map((l) => ({ '@value': `in ${l}`, '@language': l })) },
			].map((manifest) => {
				const volume = libraryVolumeOf(ADDRESS, manifest, language);
				return [volume?.title, volume?.pages[0]?.label];
			});
		expect(labels('sv')).toEqual([
			['A book', 'Bild 1'],
			['in sv', 'f. 1r'],
		]);
		expect(labels('en')[1]).toEqual(['in en', 'f. 1r']);
	});

	it('gives the first of several pictures of a page, and keeps the numbers where a page has none', () => {
		const choice = { type: 'Choice', items: [{ id: 'https://x.example/a.jpg' }, { id: 'b' }] };
		const volume = libraryVolumeOf(ADDRESS, three({ type: 'Canvas' }, page(choice)));
		expect(volume?.pages).toMatchObject([{ number: 2, image: 'https://x.example/a.jpg' }]);
	});

	it('asks the server for the picture where the manifest names only the server, as the Bodleian’s do', () => {
		const named = (service: object) => {
			const manifest = three(page({ id: SERVER, service: [service] }));
			return libraryVolumeOf(ADDRESS, manifest)?.pages[0]?.image;
		};
		expect(named({ '@id': SERVER, profile: 'http://iiif.io/api/image/2/level1.json' })).toBe(
			`${SERVER}/full/full/0/default.jpg`,
		);
		expect(named({ id: SERVER, type: 'ImageService3', profile: 'level2' })).toBe(
			`${SERVER}/full/max/0/default.jpg`,
		);
	});

	it('leads nowhere but to the web', () => {
		const volume = libraryVolumeOf(ADDRESS, three(page({ id: 'javascript:alert(1)' })));
		expect(volume?.pages).toEqual([]);
	});

	it('does not count on a server that only has sizes made beforehand', () => {
		const body = { id: 'https://x.example/1.jpg', service: [{ id: SERVER, profile: 'level0' }] };
		expect(libraryVolumeOf(ADDRESS, three(page(body)))?.pages[0]?.service).toBeUndefined();
	});

	it('is not everything that is JSON', () => {
		for (const other of [null, 'text', [], { type: 'Collection', items: [] }, { label: 'x' }])
			expect(libraryVolumeOf(ADDRESS, other)).toBeNull();
	});
});

describe('the address of a picture', () => {
	const part = {
		rect: { x: 10, y: 20, w: 300, h: 400 },
		turn: 90 as const,
		scan: { width: 1, height: 1 },
	};
	const [old, now] = (['full', 'max'] as const).map((largest) => ({
		image: `${SERVER}/full/${largest}/0/default.jpg`,
		service: SERVER,
		largest,
	}));

	it('is that of a part, in the words of each version', () => {
		expect(pictureAddress(old!, part)).toBe(`${SERVER}/10,20,300,400/full/90/default.jpg`);
		expect(pictureAddress(now!, part)).toBe(`${SERVER}/10,20,300,400/max/90/default.jpg`);
		expect(pictureAddress({ image: 'https://x.example/1.png' }, part)).toBeNull();
	});

	it('is that of a small copy, or of the whole where nothing scales it', () => {
		expect(smallAddress(old!, 400)).toBe(`${SERVER}/full/,400/0/default.jpg`);
		expect(smallAddress({ image: 'https://x.example/1.png' }, 400)).toBe('https://x.example/1.png');
	});
});

describe('opening', () => {
	afterEach(() => void vi.unstubAllGlobals());
	const answering = (answer: () => Promise<Response>) => vi.stubGlobal('fetch', vi.fn(answer));
	const why = () => findLibraryVolume(ADDRESS).catch((error: LibraryError) => error.problem);

	it('says why there is no volume', async () => {
		answering(() => Promise.reject(new TypeError('Failed to fetch')));
		expect(await why()).toBe('away');
		answering(async () => new Response('', { status: 503 }));
		expect(await why()).toBe('away');
		answering(async () => new Response('<html>'));
		expect(await why()).toBe('notManifest');
		answering(async () => Response.json(three()));
		expect(await why()).toBe('none');
	});

	it('finds the manifest in the address of a viewer', () => {
		const viewer = `https://viewer.example/?manifest=${encodeURIComponent(ADDRESS)}&page=2`;
		expect(manifestIn(viewer)).toBe(ADDRESS);
		expect(manifestIn(`https://viewer.example/?iiif-content=${ADDRESS}`)).toBe(ADDRESS);
		expect(manifestIn(ADDRESS)).toBe(ADDRESS);
	});

	it('takes an address of the web, and nothing beside it', () => {
		expect(isWebAddress(` ${ADDRESS} `)).toBe(true);
		for (const other of ['SE/RA/310187/1', 'R0001203', 'see https://x.example'])
			expect(isWebAddress(other)).toBe(false);
	});
});
