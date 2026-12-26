import { describe, expect, it } from 'vitest';
import { matchTexts, type FoundText, type ScanFile } from './match.ts';

/** A text with nothing in it but what says which page it is of. */
function text(path: string, about: Partial<FoundText> = {}): FoundText {
	const at = path.lastIndexOf('/');
	const file = path.slice(at + 1);
	const format = file.endsWith('.txt') ? 'txt' : file.includes('alto') ? 'alto' : 'page';
	const none = { picture: null, number: null, size: null, groups: [], lines: [] };
	return { ...none, format, file, folder: path.slice(0, Math.max(0, at)), ...about };
}
const scan = (path: string): ScanFile & { path: string } => {
	const at = path.lastIndexOf('/');
	return { path, name: path.slice(at + 1), folder: path.slice(0, Math.max(0, at)) };
};
const pathOf = ({ folder, file }: FoundText): string => (folder ? `${folder}/${file}` : file);

/** For each scan the files that its texts come from, the halves of one with `+`; and the files that are of no scan. */
function match(texts: readonly FoundText[], paths: readonly string[]) {
	const { matches, others } = matchTexts(texts, paths.map(scan));
	const found: Record<string, string[]> = {};
	for (const { scan, texts } of matches)
		found[scan.path] = texts.map((halves) =>
			halves.map((each) => pathOf(each) + (each.side ? ` (${each.side})` : '')).join(' + '),
		);
	return { found, others: others.map(pathOf) };
}
const foundIn = (texts: readonly FoundText[], paths: readonly string[]) =>
	match(texts, paths).found;

describe('a file is of the picture', () => {
	it.each([
		['0012.xml', '0012.jpg'],
		['0012.jpg.xml', '0012.jpg'],
		['0012.alto.xml', '0012.tif'],
		['0012.PAGE.XML', '0012.JPG'],
		['Brev 7.txt', 'brev 7.png'],
		// macOS writes the letter in two parts.
		['A\u030angermanland.xml', 'Ångermanland.jpg'],
		['sida.1.xml', 'sida.1.jpg'],
	])('that has its name: %s', (file, picture) => {
		expect(match([text(file)], ['another.jpg', picture])).toEqual({
			found: { [picture]: [file] },
			others: [],
		});
	});

	it('that it names itself, where it is called something else', () => {
		const texts = [
			text('p1.xml', { picture: '0012.jpg' }),
			text('p2.xml', { picture: 'C:\\skannat\\0013.TIF' }),
			text('p3.xml', { picture: 'file:/skannat/0014.jpg' }),
			text('p4.xml', { picture: 'elsewhere.jpg' }),
		];
		expect(match(texts, ['0012.jpg', '0013.jpg', '0014.jpg'])).toEqual({
			found: { '0012.jpg': ['p1.xml'], '0013.jpg': ['p2.xml'], '0014.jpg': ['p3.xml'] },
			others: ['p4.xml'],
		});
	});

	it('that has its name rather than the one that it names itself', () => {
		const texts = [text('0012.xml', { picture: '0013.jpg' })];
		expect(foundIn(texts, ['0013.jpg', '0012.jpg'])).toEqual({ '0012.jpg': ['0012.xml'] });
	});
});

describe('a file with several pages', () => {
	it('of plain text names the picture of each', () => {
		const texts = [
			text('0002.txt', { picture: '0001.jpg', number: 1 }),
			text('0002.txt', { picture: '0002', number: 2 }),
			text('0002.txt', { picture: 'none.jpg', number: 3 }),
		];
		expect(match(texts, ['0001.jpg', '0002.jpg'])).toEqual({
			found: { '0001.jpg': ['0002.txt'], '0002.jpg': ['0002.txt'] },
			others: ['0002.txt'],
		});
	});

	it('is of the pages of the one file that they were in', () => {
		const pages = ['brev-01.jpg', 'brev-02.jpg', 'brev-10.jpg'];
		const texts = [2, 10].map((number) => text('x.alto.xml', { picture: '/tmp/brev.pdf', number }));
		expect(foundIn(texts, pages)).toEqual({
			'brev-02.jpg': ['x.alto.xml'],
			'brev-10.jpg': ['x.alto.xml'],
		});
		const named = [text('brev.alto.xml', { number: 1 })];
		expect(foundIn(named, pages)).toEqual({ 'brev-01.jpg': ['brev.alto.xml'] });
	});
});

describe('the pages of an opening', () => {
	it('are one text of their scan, the left one first', () => {
		const texts = [text('0012_right.page.xml'), text('0012_left.page.xml')];
		expect(foundIn(texts, ['0012.jpg'])).toEqual({
			'0012.jpg': ['0012_left.page.xml (left) + 0012_right.page.xml (right)'],
		});
	});

	it('may have a text on one of them alone', () => {
		expect(foundIn([text('0012_right.txt')], ['0012.jpg'])).toEqual({
			'0012.jpg': ['0012_right.txt (right)'],
		});
	});

	it('are pictures of their own where there are such', () => {
		const pictures = ['0012.jpg', '0012_left.jpg'];
		expect(foundIn([text('0012_left.xml')], pictures)).toEqual({
			'0012_left.jpg': ['0012_left.xml'],
		});
	});
});

describe('of several files for a scan', () => {
	it('those in the format that says the most are taken', () => {
		const all = [
			'txt/1.txt',
			'alto/1.alto.xml',
			'page/1.xml',
			'txt/2.txt',
			'alto/2.alto.xml',
			'txt/3.txt',
		];
		expect(
			match(
				all.map((path) => text(path)),
				['1.jpg', '2.jpg', '3.jpg'],
			),
		).toEqual({
			found: { '1.jpg': ['page/1.xml'], '2.jpg': ['alto/2.alto.xml'], '3.jpg': ['txt/3.txt'] },
			others: [],
		});
	});

	it('each of the same format is a text of its own', () => {
		expect(foundIn([text('first/1.xml'), text('second/1.xml')], ['1.jpg'])).toEqual({
			'1.jpg': ['first/1.xml', 'second/1.xml'],
		});
		const halves = ['a/1_left.xml', 'a/1_right.xml', 'b/1_left.xml', 'b/1_right.xml'];
		expect(
			foundIn(
				halves.map((path) => text(path)),
				['1.jpg'],
			),
		).toEqual({
			'1.jpg': [
				'a/1_left.xml (left) + a/1_right.xml (right)',
				'b/1_left.xml (left) + b/1_right.xml (right)',
			],
		});
	});
});

describe('of several scans with the same name', () => {
	it('a text is of the one that lies nearest', () => {
		const pictures = ['/Bok/ett/1.jpg', '/Bok/två/1.jpg', '/Bok/tre/bilder/1.jpg'];
		// The first volume has none.
		const texts = [text('/Bok/två/page/1.xml'), text('/Bok/tre/page/1.xml')];
		expect(foundIn(texts, pictures)).toEqual({
			'/Bok/två/1.jpg': ['/Bok/två/page/1.xml'],
			'/Bok/tre/bilder/1.jpg': ['/Bok/tre/page/1.xml'],
		});
		const onWindows = [text('x', { file: '1.xml', folder: 'C:\\Bok\\två\\page' })];
		const [match] = matchTexts(
			onWindows,
			['C:\\Bok\\ett', 'C:\\Bok\\två'].map((folder) => ({ name: '1.jpg', folder })),
		).matches;
		expect(match.scan.folder).toBe('C:\\Bok\\två');
	});

	it('the texts go in their order where nothing says how near they are', () => {
		const pictures = ['1.jpg', '1.jpg'].map((name, i) => ({ name, i }));
		const texts = [text('ett/1.xml'), text('ett/1.txt'), text('två/1.txt'), text('två/1.xml')];
		const { matches } = matchTexts(texts, pictures);
		expect(matches.map(({ scan, texts: [[its]] }) => [scan.i, pathOf(its)])).toEqual([
			[0, 'ett/1.xml'],
			[1, 'två/1.xml'],
		]);
	});
});
