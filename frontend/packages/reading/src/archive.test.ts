import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	ArchiveError,
	fetchPageImage,
	fetchPageText,
	findVolume,
	givesPictures,
	pageImageUrl,
	pageTextUrl,
	pageThumbUrl,
	pictureIdIn,
	volumeOf,
} from './archive.ts';

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe('pictureIdIn', () => {
	it('takes a volume id and a page id, in either case', () => {
		expect(pictureIdIn(' R0001203 ')).toEqual({ id: 'R0001203' });
		expect(pictureIdIn('c0102576_00014')).toEqual({ id: 'C0102576', page: 14 });
	});

	it('takes an id without a letter, as the church books have', () => {
		expect(pictureIdIn('00113203')).toEqual({ id: '00113203' });
		expect(pictureIdIn('40006558_00037')).toEqual({ id: '40006558', page: 37 });
		expect(pictureIdIn('https://sok.riksarkivet.se/bildvisning/00113203_00045')).toEqual({
			id: '00113203',
			page: 45,
		});
	});

	it('takes the addresses of the archive', () => {
		for (const url of [
			'https://sok.riksarkivet.se/bildvisning/R0001203_00003',
			'https://sok.riksarkivet.se/bildvisning/R0001203_00003?partner=x#?c=0',
			'https://lbiiif.riksarkivet.se/arkis!R0001203_00003/full/max/0/default.jpg',
			'https://lbiiif.riksarkivet.se/arkis%21R0001203_00003/info.json',
		])
			expect(pictureIdIn(url)).toEqual({ id: 'R0001203', page: 3 });
		expect(pictureIdIn('https://lbiiif.riksarkivet.se/arkis!R0001203/manifest')).toEqual({
			id: 'R0001203',
		});
	});

	it('leaves a reference code to the catalogue', () => {
		expect(pictureIdIn('SE/RA/310187/1')).toBeNull();
		expect(pictureIdIn('SE/KrA/0425:15/2')).toBeNull();
		expect(pictureIdIn('SE/RA/12345678/2')).toBeNull();
	});
});

describe('volumeOf', () => {
	const both = (sv: string, en: string) => ({ sv: [sv], en: [en] });
	const manifest = {
		label: both('Kommissorialrätt, SE/RA/310187/1 (1676-1677)', 'Kommissorialrätt, …'),
		metadata: [
			{ label: both('Arkiv', 'Archive'), value: { none: ['Kommissorialrätt i Stockholm'] } },
			{ label: both('Referenskod', 'Reference code'), value: { none: ['SE/RA/310187/1'] } },
			{ label: both('Datering', 'Date'), value: { none: ['1676-1677'] } },
		],
		items: [
			{ id: 'https://x/arkis!R0001203_00001/canvas', width: 4893, height: 3712 },
			{ id: 'https://x/arkis!R0001203_00003/canvas' },
		],
	};

	it('takes the archive, the reference code and the date', () => {
		expect(volumeOf('R0001203', manifest)).toMatchObject({
			title: 'Kommissorialrätt i Stockholm',
			reference: 'SE/RA/310187/1',
			date: '1676-1677',
		});
	});

	it('numbers the pages as the pictures are numbered, not by their place', () => {
		expect(volumeOf('R0001203', manifest).pages).toEqual([
			{ number: 1, size: { width: 4893, height: 3712 } },
			{ number: 3, size: undefined },
		]);
		expect(pageImageUrl('R0001203', 3)).toBe(
			'https://lbiiif.riksarkivet.se/arkis!R0001203_00003/full/max/0/default.jpg',
		);
	});

	it('says of which pages the archive has a text, and only where that is at the address it always is', () => {
		const alto = (id: string) => [{ id, type: 'ALTO', format: 'application/xml+alto' }];
		const { pages } = volumeOf('R0001203', {
			items: [
				{ id: 'https://x/arkis!R0001203_00001/canvas', seeAlso: alto(pageTextUrl('R0001203', 1)) },
				{ id: 'https://x/arkis!R0001203_00002/canvas' },
				{
					id: 'https://x/arkis!R0001203_00003/canvas',
					seeAlso: alto('https://elsewhere.test/3.xml'),
				},
			],
		});
		expect(pages.map(({ hasText }) => hasText ?? false)).toEqual([true, false, false]);
		expect(pageTextUrl('R0001203', 6)).toBe(
			'https://sok.riksarkivet.se/dokument/alto/R000/R0001203/R0001203_00006.xml',
		);
	});

	it('falls back to the label, the reference code, then the id, for a manifest that says little', () => {
		const [, reference] = manifest.metadata;
		expect(volumeOf('R1', { label: { none: ['En volym'] } }).title).toBe('En volym');
		expect(volumeOf('R1', { metadata: [reference!] }).title).toBe('SE/RA/310187/1');
		expect(volumeOf('R1', {}).title).toBe('R1');
	});

	it('numbers pictures by their place where they have no number, and gives no half a size', () => {
		const items = [
			{ id: 'https://x/a', width: 10 },
			{ id: 'https://x/b', height: 10 },
		];
		expect(volumeOf('R1', { items }).pages).toEqual([
			{ number: 1, size: undefined },
			{ number: 2, size: undefined },
		]);
	});
});

describe('a page’s picture', () => {
	it('is asked for whole, small, or as a part of the scan that is turned upright', () => {
		const picture = 'https://lbiiif.riksarkivet.se/arkis!R0001203_00007';
		expect(pageImageUrl('R0001203', 7)).toBe(`${picture}/full/max/0/default.jpg`);
		expect(pageThumbUrl('R0001203', 7, 440)).toBe(`${picture}/full/,440/0/default.jpg`);
		const rect = { x: 10, y: 20, w: 300, h: 400 };
		const part = { rect, turn: 90, scan: { width: 1000, height: 800 } } as const;
		expect(pageImageUrl('R0001203', 7, part)).toBe(`${picture}/10,20,300,400/max/90/default.jpg`);
	});

	const answer = (body: BodyInit, type: string, status = 200) =>
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => new Response(body, { status, headers: { 'content-type': type } })),
		);
	/** What the archive is said to do instead of giving one. */
	const problem = () =>
		fetchPageImage('R0001203', 7).then(
			() => 'none',
			(error) => (error instanceof ArchiveError ? `${error.problem}: ${error.cause}` : error),
		);

	it('is none where the archive answers with something else', async () => {
		answer('a picture', 'image/jpeg');
		expect(await (await fetchPageImage('R0001203', 7))?.text()).toBe('a picture');
		answer('a picture', 'image/jpeg', 403);
		expect(await fetchPageImage('R0001203', 7)).toBeNull();
		answer('Not here', 'text/html');
		expect(await fetchPageImage('R0001203', 7)).toBeNull();
	});

	it('is asked for again where it broke off and the browser did not say so', async () => {
		const jpeg = (...rest: number[]) => new Uint8Array([0xff, 0xd8, 1, 2, ...rest]);
		const whole = jpeg(3, 4, 0xff, 0xd9, 0);
		/** One after the other; with their length where the server says that. */
		const comes = (...all: [body: Uint8Array<ArrayBuffer>, length?: number][]) => {
			const ask = vi.fn(async () => {
				const [body, length] = all.shift()!;
				const headers = { 'content-type': 'image/jpeg' };
				return new Response(body, {
					headers: length ? { ...headers, 'content-length': `${length}` } : headers,
				});
			});
			vi.stubGlobal('fetch', ask);
			return ask;
		};
		const size = async () => (await fetchPageImage('R0001203', 7))?.size;

		comes([whole]);
		expect(await size()).toBe(9);
		const ask = comes([jpeg(3)], [whole]);
		expect(await size()).toBe(9);
		// Not the one that the browser may have kept.
		expect(ask).toHaveBeenLastCalledWith(
			pageImageUrl('R0001203', 7),
			expect.objectContaining({ cache: 'reload' }),
		);
		comes([jpeg(3), 9], [whole, 9]);
		expect(await size()).toBe(9);
		// It has all that the server has.
		comes([jpeg(3), 5]);
		expect(await size()).toBe(5);
		comes([jpeg(3)], [jpeg(3)]);
		expect(await size()).toBe(5);
		comes([jpeg(3)], [jpeg(3, 4)]);
		expect(await problem()).toBe('pictures: Error: The picture broke off.');
	});

	it('is still to come where the archive cannot give any now', async () => {
		for (const status of [429, 500, 503]) {
			answer('Not now', 'text/html', status);
			expect(await problem()).toBe(`pictures: Error: HTTP ${status}`);
		}
		vi.stubGlobal('fetch', async () => {
			throw new TypeError('Failed to fetch');
		});
		expect(await problem()).toBe('pictures: TypeError: Failed to fetch');
		const brokenOff = new ReadableStream({
			start: (body) => body.error(new TypeError('network error')),
		});
		answer(brokenOff, 'image/jpeg');
		expect(await problem()).toBe('pictures: TypeError: network error');
	});

	describe('over a line that falls silent', () => {
		const image = { headers: { 'content-type': 'image/jpeg' } };
		/** What comes in the end: the picture's text, or the problem. */
		let came: string | undefined;
		const fetchIt = () =>
			void fetchPageImage('R0001203', 7).then(
				async (picture) => (came = `${picture!.type} ${await picture!.text()}`),
				(error: ArchiveError) => (came = `${error.problem}: ${error.cause}`),
			);
		const seconds = (n: number) => vi.advanceTimersByTimeAsync(1000 * n);

		beforeEach(() => {
			vi.useFakeTimers();
			came = undefined;
		});
		afterEach(() => {
			expect(vi.getTimerCount()).toBe(0);
			vi.useRealTimers();
		});

		it('is not waited for longer than a minute before it begins', async () => {
			vi.stubGlobal('fetch', (_: string, { signal }: { signal: AbortSignal }) => {
				const { promise, reject } = Promise.withResolvers<Response>();
				signal.addEventListener('abort', () => reject(signal.reason));
				return promise;
			});
			fetchIt();
			await seconds(59);
			expect(came).toBeUndefined();
			await seconds(1);
			expect(came).toMatch(/^pictures: AbortError/);
		});

		it('may take longer than that as long as more of it comes', async () => {
			let body: ReadableStreamDefaultController<Uint8Array>;
			vi.stubGlobal('fetch', async (_: string, { signal }: { signal: AbortSignal }) => {
				const stream = new ReadableStream<Uint8Array>({ start: (its) => void (body = its) });
				signal.addEventListener('abort', () => body.error(signal.reason));
				return new Response(stream, image);
			});
			const send = (text: string) => body.enqueue(new TextEncoder().encode(text));
			fetchIt();
			for (const piece of ['a ', 'whole ', 'picture']) {
				await seconds(50);
				send(piece);
			}
			await seconds(50);
			body!.close();
			await seconds(0);
			expect(came).toBe('image/jpeg a whole picture');

			fetchIt();
			await seconds(50);
			send('half a ');
			await seconds(60);
			expect(came).toMatch(/^pictures: AbortError/);
		});
	});
});

describe('whether the archive gives pictures now', () => {
	/** It gives those of these pages alone. */
	const gives = (...pages: number[]) =>
		vi.stubGlobal(
			'fetch',
			vi.fn(async (url: string) => {
				const page = Number(/_(\d+)\/full\/max/.exec(url)![1]);
				if (page === 9) throw new TypeError('Failed to fetch');
				const status = pages.includes(page) ? 200 : 503;
				return new Response('picture', { status, headers: { 'content-type': 'image/jpeg' } });
			}),
		);

	it('is told by the first of them that comes', async () => {
		gives(2, 3);
		expect(await givesPictures('R0001203', [9, 1, 2, 3])).toBe(true);
		expect(fetch).toHaveBeenCalledTimes(3);
	});

	it('is told by the beginning of one, and the rest of it is not fetched', async () => {
		const cancel = vi.fn();
		const headers = { 'content-type': 'image/jpeg' };
		vi.stubGlobal('fetch', async () => new Response(new ReadableStream({ cancel }), { headers }));
		expect(await givesPictures('R0001203', [1])).toBe(true);
		expect(cancel).toHaveBeenCalledOnce();
	});

	it('is told by the archive, not by what the browser has kept', async () => {
		gives(1);
		await givesPictures('R0001203', [1]);
		expect(vi.mocked(fetch).mock.calls[0]![1]).toMatchObject({ cache: 'no-store' });
	});

	it('is not so where none of them comes', async () => {
		gives();
		expect(await givesPictures('R0001203', [1, 9])).toBe(false);
		expect(await givesPictures('R0001203', [])).toBe(false);
	});
});

describe('findVolume', () => {
	const answers = (answer: (url: string) => Promise<Response>) =>
		vi.stubGlobal(
			'fetch',
			vi.fn((url: string, init: RequestInit) =>
				init.signal?.aborted ? Promise.reject(init.signal.reason) : answer(url),
			),
		);
	const problem = (text: string) =>
		findVolume(text).then(
			() => 'found',
			(error) => (error instanceof ArchiveError ? `${error.problem} ${error.asked}` : error),
		);

	it('opens a volume by its pictures’ id without asking the catalogue', async () => {
		answers(async () =>
			Response.json({ items: [{ id: 'https://x/arkis!R0001203_00003/canvas' }] }),
		);
		expect(await findVolume('R0001203_00003')).toMatchObject({
			volume: { id: 'R0001203', pages: [{ number: 3 }] },
			page: 3,
		});
		expect(vi.mocked(fetch).mock.calls.map(([url]) => url)).toEqual([
			'https://lbiiif.riksarkivet.se/arkis!R0001203/manifest',
		]);
	});

	/** The catalogue's record of a volume, with these links in it. */
	const record = (links: string) =>
		`<?xml version="1.0" encoding="utf-8"?>
		<OAI-PMH xmlns="http://www.openarchives.org/OAI/2.0/"><GetRecord><record><metadata>
		<ead xmlns="urn:isbn:1-931666-22-9" xmlns:xlink="http://www.w3.org/1999/xlink"><archdesc><did>
			<unitid type="call number">SE/RA/310187/1</unitid>${links}
		</did></archdesc></ead></metadata></record></GetRecord></OAI-PMH>`;
	const catalogue = (says: string, status = 200) =>
		answers(async (url) =>
			url.startsWith('https://oai-pmh.')
				? new Response(says, { status })
				: Response.json({ items: [{ id: 'https://x/arkis!R0001203_00001/canvas' }] }),
		);

	it('asks the catalogue for the pictures of a reference code', async () => {
		catalogue(
			record(`<dao xlink:role="SERVICE" xlink:href="https://lbiiif.riksarkivet.se" xlink:title="service"/>
				<dao xlink:role="TEXT" xlink:href="https://sok.riksarkivet.se/bildvisning/R0001203?partner=ape"/>
				<dao xlink:role="IMAGE" xlink:href="https://lbiiif.riksarkivet.se/arkis!R0009999_00319/full/max/0/default.jpg"/>`),
		);
		expect(await findVolume(' SE/RA/310187/1 ')).toMatchObject({ volume: { id: 'R0001203' } });
		expect(vi.mocked(fetch).mock.calls.map(([url]) => url)).toEqual([
			'https://oai-pmh.riksarkivet.se/OAI?verb=GetRecord&identifier=SE%2FRA%2F310187%2F1&metadataPrefix=oai_ape_ead',
			'https://lbiiif.riksarkivet.se/arkis!R0001203/manifest',
		]);
	});

	it('takes a link however the record writes it', async () => {
		catalogue(
			record(`<ead:dao\n\txlink:role='TEXT'\n\txlink:href = 'https://x/R0001203'></ead:dao>`),
		);
		expect(await findVolume('SE/RA/310187/1')).toMatchObject({ volume: { id: 'R0001203' } });
	});

	it('tells an unknown reference code from a volume without pictures', async () => {
		catalogue(`<OAI-PMH><error code="idDoesNotExist">No such record</error></OAI-PMH>`);
		expect(await problem('SE/RA/1/1')).toBe('unknown SE/RA/1/1');
		catalogue('', 404);
		expect(await problem('SE/RA/1/1')).toBe('unknown SE/RA/1/1');
		catalogue(record(''));
		expect(await problem('SE/RA/310187/1')).toBe('none SE/RA/310187/1');
	});

	it.each(['Johan Andersson', 'domböcker 1750', 'https://sok.riksarkivet.se/'])(
		'asks nobody about what names no volume: %s',
		async (text) => {
			answers(async () => new Response('', { status: 404 }));
			expect(await problem(text)).toBe(`unclear ${text}`);
			expect(fetch).not.toHaveBeenCalled();
		},
	);

	it('tells a catalogue that never answers from pictures that do not', async () => {
		answers(() => new Promise(() => {}));
		vi.spyOn(AbortSignal, 'timeout').mockReturnValue(AbortSignal.abort());
		expect(await problem('SE/RA/310187/1')).toBe('catalogue SE/RA/310187/1');
		expect(await problem('R0001203')).toBe('pictures R0001203');
		vi.restoreAllMocks();

		answers(async () => new Response('', { status: 500 }));
		expect(await problem('R0001203')).toBe('pictures R0001203');
	});

	it('says that there are no pictures', async () => {
		answers(async () => new Response('', { status: 404 }));
		expect(await problem('R0001203')).toBe('none R0001203');
		answers(async () => Response.json({ items: [] }));
		expect(await problem('R0001203')).toBe('none R0001203');
	});
});

describe('fetchPageText', () => {
	const answer = (body: BodyInit | null, init?: ResponseInit) => {
		const asked = vi.fn<typeof fetch>().mockResolvedValue(new Response(body, init));
		vi.stubGlobal('fetch', asked);
		return asked;
	};

	it('fetches the text of a page', async () => {
		const asked = answer('<alto/>');
		const text = await fetchPageText('R0001203', 6);
		expect(new TextDecoder().decode(text!)).toBe('<alto/>');
		expect(asked.mock.calls[0]?.[0]).toBe(pageTextUrl('R0001203', 6));
	});

	it('is null where the archive has none after all', async () => {
		answer(null, { status: 404 });
		expect(await fetchPageText('R0001203', 6)).toBeNull();
	});

	it('rejects where the archive does not answer, so that it is asked again', async () => {
		answer(null, { status: 503 });
		await expect(fetchPageText('R0001203', 6)).rejects.toThrow('texts');
		vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockRejectedValue(new TypeError('offline')));
		await expect(fetchPageText('R0001203', 6)).rejects.toThrow('texts');
	});
});
