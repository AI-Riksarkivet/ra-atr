/** A list of what the pictures of a folder are, as people keep one beside their scans. */
import { describe, expect, it } from 'vitest';
import { exportPages } from '../export.ts';
import { readerPage } from '../fixtures.ts';
import { readPictureList } from './picture-list.ts';

const read = (text: string) => readPictureList(new TextEncoder().encode(text));
const LETTER = [{ file: '0001.jpg', about: { title: 'Brev', date: '1882', reference: 'A:1' } }];

describe('a list of pictures as CSV', () => {
	it.each([
		['File name,Title,Date,Reference code\r\n0001.jpg,Brev,1882,A:1\r\n'],
		['signum;datum;titel;fil\n A:1 ;1882;Brev;0001.jpg'],
		['Filnamn\tRubrik\tDatering\tReferenskod\n0001.jpg\tBrev\t1882\tA:1\n'],
		['\ufeffsep=;\nFIL_NAMN;Titel;Datum;Referens;Pris\n0001.jpg;Brev;1882;A:1;5,50\n'],
		['\n"file","title","date","reference"\n"0001.jpg","Brev","1882","A:1"\n\n'],
	])('is read by the words in its head: %j', (text) => {
		expect(read(text)).toEqual(LETTER);
	});

	it('is read as an older program in western Europe wrote it', () => {
		const bytes = Uint8Array.from('fil;titel\n1.jpg;Från Växjö', (c) => c.charCodeAt(0));
		expect(readPictureList(bytes)).toEqual([{ file: '1.jpg', about: { title: 'Från Växjö' } }]);
	});

	it('keeps what stands in quotes together, in one line', () => {
		expect(read('file,title\n1.jpg,"Brev, till ""Anna""\nfrån Karl"\n2.jpg,Kvitto')).toEqual([
			{ file: '1.jpg', about: { title: 'Brev, till "Anna" från Karl' } },
			{ file: '2.jpg', about: { title: 'Kvitto' } },
		]);
	});

	it('has nothing of a row that says nothing, or not of which picture', () => {
		expect(read('file,title,date\n1.jpg,,\n,Brev,1882\n2.jpg\n3.jpg,, 1700 ')).toEqual([
			{ file: '3.jpg', about: { date: '1700' } },
		]);
	});

	it('takes a column of names for that of the files only where no other is', () => {
		expect(read('name,title\n1.jpg,Brev')).toEqual([{ file: '1.jpg', about: { title: 'Brev' } }]);
		expect(read('namn,fil,titel\nAnna,1.jpg,Brev')?.[0]?.file).toBe('1.jpg');
	});

	it('is none where the head does not say which picture, or nothing of it', () => {
		expect(read('Mjöl,12\nSocker,4')).toBeNull();
		expect(read('file,price\n1.jpg,3')).toBeNull();
		expect(read('title,date\nBrev,1882')).toBeNull();
		expect(read('')).toBeNull();
	});

	it('is none where this app has written it itself', async () => {
		for (const format of ['csv', 'tables', 'json'] as const) {
			const page = { ...readerPage(), about: { title: 'Brev' } };
			for (const pages of [[page], [page, { ...page, name: 'b.jpg' }]]) {
				const { bytes } = await exportPages(pages, { format, name: 'Bok', joined: true });
				expect(readPictureList(bytes), format).toBeNull();
			}
		}
	});

	it('has no more of a title than a person would read', () => {
		expect(read(`file,title\n1.jpg,${'a'.repeat(5000)}`)?.[0]?.about.title).toHaveLength(1000);
	});
});

describe('a list of pictures as JSON', () => {
	const row = { filename: '0001.jpg', Titel: 'Brev', date: 1882, signum: 'A:1' };
	it.each([
		['a list', [row]],
		['a list in something else', { version: 1, images: [row] }],
		['by the names', { '0001.jpg': { title: 'Brev', date: '1882', reference: 'A:1' } }],
	])('%s', (_, value) => {
		expect(read(JSON.stringify(value))).toEqual(LETTER);
	});

	it('is none where it is something else, or damaged', () => {
		for (const text of ['[1, null, "a"]', '{"a": 1}', 'null', '{"a": ', '[{"file": {}}]'])
			expect(read(text), text).toBeNull();
	});
});
