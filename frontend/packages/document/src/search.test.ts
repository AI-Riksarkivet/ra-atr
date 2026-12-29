import { describe, expect, it } from 'vitest';
import type { Line, LineGroup, Rect } from './page.ts';
import {
	findsIn,
	foundLines,
	PageText,
	partsOfFind,
	rangesOf,
	similarIn,
	typedFor,
	wordRanges,
} from './search.ts';

it('finds every place of a text, whatever the case', () => {
	expect(rangesOf('Anna och anna', 'ANNA')).toEqual([
		[0, 4],
		[9, 13],
	]);
	expect(rangesOf('Anna', '')).toEqual([]);
	// The small form of İ is two characters: the places would be wrong.
	expect(rangesOf('İ Anna', 'anna')).toEqual([]);
});

it('finds several things at once, with a bar between them', () => {
	expect(rangesOf('12 daler, 4 öre och 3 mark', 'MARK | daler|öre')).toEqual([
		[3, 8],
		[12, 15],
		[22, 26],
	]);
	// Of two that overlap the longer, or the one that begins first.
	expect(rangesOf('Nils Andersson', 'nils | nils and | andersson')).toEqual([[0, 8]]);
	expect(rangesOf('Nils Andersson', 'ls An | nils | son')).toEqual([
		[0, 4],
		[11, 14],
	]);
	expect(rangesOf('a | b', '|')).toEqual([]);
	// One that ends where the next begins is in nobody's way.
	for (const text of ['varwar', 'warvar'])
		expect(rangesOf(text, 'var')).toEqual([
			[0, 3],
			[3, 6],
		]);
});

describe('an old spelling', () => {
	/** What is marked in a text for a query. */
	const marked = (text: string, query: string): string[] =>
		rangesOf(text, query).map((range) => text.slice(...range));

	it('is found by today’s, and the other way round', () => {
		const line = 'wid Qwarnen, som hwar man wet';
		expect(marked(line, 'kvarn')).toEqual(['Qwarn']);
		expect(marked(line, 'var')).toEqual(['war', 'hwar']);
		expect(marked('vid kvarnen', 'QWARN')).toEqual(['kvarn']);
		expect(marked('Anno 1688 then 3 Maij', '3 maj')).toEqual(['3 Maij']);
	});

	it('is marked with the letters that today’s has no more', () => {
		expect(marked('effter tw åhrs tijd', 'års tid')).toEqual(['åhrs tijd']);
		expect(marked('medh Gudz hielp', 'guds | med | hjälp')).toEqual(['med', 'Gudz', 'hielp']);
		expect(marked('Axel och Saxo', 'aks')).toEqual(['Ax', 'ax']);
	});

	it('gives way to what stands there as it was typed', () => {
		expect(marked('Danne, danska, dahn', 'dan')).toEqual(['Dan', 'dan', 'dahn']);
		expect(marked('hafva och hava', 'hava')).toEqual(['hafva', 'hava']);
	});

	it('is left out where the word stands in quotation marks', () => {
		const line = 'qwarn, qvarn af kvarn';
		for (const query of ['"kvarn"', '”kvarn”', '“ Kvarn ”', '«kvarn»'])
			expect(marked(line, query)).toEqual(['kvarn']);
		expect(marked(line, '"qvarn" | av')).toEqual(['qvarn', 'af']);
		// A single one is a letter like any other.
		expect(marked('3" bred', '3"')).toEqual(['3"']);
		expect(marked('"', '"')).toEqual(['"']);
	});

	it('is found over the blanks of a table’s row', () => {
		expect(rangesOf('Qwarn\t\t12 daler', 'kvarn 12')).toEqual([[0, 9]]);
	});

	it('is not looked for where hardly a letter is left of it', () => {
		expect(marked('och kom', 'ch')).toEqual(['ch']);
		expect(marked('Kåhlgård', 'h')).toEqual(['h']);
	});
});

describe('a similar word', () => {
	/** A line whose words the model was so sure of. */
	const read = (text: string, sure: (number | undefined)[], more: Partial<Line> = {}): Line => ({
		...line(0, 0, []),
		text,
		words: text.split(' ').map((word, i) => ({
			text: word,
			bbox: at(0, 0),
			...(sure[i] !== undefined && { certainty: sure[i] }),
		})),
		...more,
	});
	const found = (line: Line, query: string): string[] => {
		const on = { lines: [line], groups: [group({ lineIds: [0] })] };
		const finds = findsIn(on, query);
		// What is asked of every page of a volume says the same.
		expect(new PageText(on).has(query)).toBe(finds.length > 0);
		return finds.map(({ range }) => line.text.slice(...range));
	};

	it('is found where it is asked for, and the model was not sure of it', () => {
		const line = read('Zinck Zirk Zing Sink Zink', [0.4, 0.95, 0.94, undefined, 0.99]);
		expect(found(line, 'zink')).toEqual(['Zinck', 'Zink']);
		expect(found(line, 'zink~')).toEqual(['Zinck', 'Zing', 'Sink', 'Zink']);
		expect(found(line, 'ZINK ~1')).toEqual(['Zinck', 'Zing', 'Sink', 'Zink']);
		expect(found(line, 'zoll~')).toEqual([]);
		// Who asks for similar words does not mean this spelling only.
		expect(found(line, '"zink"~')).toEqual(['Zinck', 'Zing', 'Sink', 'Zink']);
	});

	it('is found in a line that does not know its words, and not in one that somebody has seen to', () => {
		expect(found(read('en Zirk', [0.9, 0.2], { words: undefined }), 'zink~')).toEqual(['Zirk']);
		expect(found(read('en Zirk', [0.9, 0.2], { checked: true }), 'zink~')).toEqual([]);
		expect(found(read('en Zirk', [0.9, 0.2], { edited: true }), 'zink~')).toEqual([]);
	});

	it('is none that a person has written in a row whose other cells are as they were read', () => {
		const row = read('Zirk Zing', [undefined, 0.4], { text: 'Zirk\tZing', edited: true });
		expect(found(row, 'zink~')).toEqual(['Zing']);
	});

	it('is each of a passage’s words', () => {
		const line = read('Carl Zirk och Karl den Zink', [0.99, 0.3, 0.99, 0.4, 0.99, 0.99]);
		expect(found(line, 'carl zink~')).toEqual(['Carl Zirk']);
		expect(found(line, 'zink och~ | karl')).toEqual(['Carl', 'Zirk och', 'Karl']);
		// The text ends before the second of them.
		expect(found(read('Zirk Carll', [0.3, 0.3]), 'carl zink~')).toEqual([]);
	});

	it('says that it is not what was typed', () => {
		const lines = [read('Zirk Zinck Zink', [0.4, 0.4, 0.4])];
		const finds = findsIn({ lines, groups: [group({ lineIds: [0] })] }, 'zink~');
		expect(finds.map(({ how }) => how)).toEqual(['similar', 'respelled', undefined]);
	});

	it('can be asked for with the same query, and left out again', () => {
		const other = (query: string) => similarIn(query)?.otherwise;
		expect(similarIn('zink')).toEqual({ isAsked: false, otherwise: 'zink~' });
		expect(similarIn('zink ~1')).toEqual({ isAsked: true, otherwise: 'zink' });
		expect(other(' carl zink | "nils" | och|')).toBe('carl zink~ | "nils" | och');
		expect(other('carl zink~ | "nils" | och')).toBe('carl zink | "nils" | och');
		// Not for all of it yet.
		expect(similarIn('carl~ | zink')).toEqual({ isAsked: false, otherwise: 'carl~ | zink~' });
		expect(other('"zink"~')).toBe('"zink"');
		for (const query of ['', 'och', 'och~', '"zink"', '1688 | "a b"'])
			expect(similarIn(query)).toBeNull();
	});
});

it('knows no words where the line has others than its text', () => {
	const words = ['Kära', 'Syster'].map((text) => ({ text, bbox: { x: 0, y: 0, w: 1, h: 1 } }));
	expect(wordRanges({ text: 'Kära  Syster', words })).toEqual([
		[0, 4],
		[6, 12],
	]);
	expect(wordRanges({ text: 'Kära', words })).toEqual([]);
	expect(wordRanges({ text: 'Kära' })).toEqual([]);
});

const at = (x: number, y: number, w = 80): Rect => ({ x, y, w, h: 40 });
const NOWHERE = at(0, 0, 0);

/** A line of these words, each with its place; `y` is that of the line. */
const line = (id: number, y: number, words: [text: string, place: Rect][]): Line => ({
	id,
	bbox: { ...at(0, y, 900), confidence: 1 },
	text: words.map(([text]) => text).join(' '),
	confidence: 1,
	complete: true,
	words: words.map(([text, bbox]) => ({ text, bbox })),
});
const lines = [
	line(1, 100, [
		['att', at(10, 100)],
		['Dannemora', at(110, 100)],
		['bruk', at(210, 100)],
	]),
	line(2, 200, [
		['Danne', at(10, 200)],
		['wid', at(110, 200)],
		['danska', at(210, 200)],
	]),
	line(3, 300, [['Dannäs', NOWHERE]]),
];
const block = { id: 'a', name: 'Text', collapsed: false, rect: at(0, 90, 1000) };
const group = (more: Partial<LineGroup> = {}): LineGroup => ({
	...block,
	lineIds: [2, 1, 3],
	...more,
});
const page = { lines, groups: [group()] };
const linesWith = (query: string, on = page) => foundLines(on, findsIn(on, query));
const places = (query: string, groups = [group()]) =>
	linesWith(query, { lines, groups }).map(({ id, places }) => [
		id,
		places.map(({ x, y }) => [x, y]),
	]);

describe('what is searched for on a page', () => {
	it('is found in the lines, in reading order, whatever the case', () => {
		expect(linesWith('DANN').map(({ id, text }) => [id, text])).toEqual([
			[2, 'Danne wid danska'],
			[1, 'att Dannemora bruk'],
			[3, 'Dannäs'],
		]);
		expect(linesWith('')).toEqual([]);
		const text = new PageText(page);
		const asked = ['DANN', 'zink | bruk', 'zink', ''];
		expect(asked.map((query) => text.has(query))).toEqual([true, true, false, false]);
	});

	it('stands where its words do, all of them', () => {
		expect(places('dan').slice(0, 2)).toEqual([
			[
				2,
				[
					[10, 200],
					[210, 200],
				],
			],
			[1, [[110, 100]]],
		]);
		// It goes from one word into the next.
		expect(places('ra bruk')).toEqual([
			[
				1,
				[
					[110, 100],
					[210, 100],
				],
			],
		]);
	});

	it('is in its line where the words have no places, and in its block where the line has none either', () => {
		expect(places('dannäs')).toEqual([[3, [[0, 300]]]]);
		// Of a page reader's lines nobody knows where they are.
		expect(places('dannäs', [group({ reader: true })])).toEqual([[3, [[0, 90]]]]);
		expect(places('dannäs', [group({ reader: true, rect: undefined })])).toEqual([[3, []]]);
	});

	it('is marked once in a word that has it twice', () => {
		expect(places('a')[1]).toEqual([
			1,
			[
				[10, 100],
				[110, 100],
			],
		]);
	});

	it('is stepped to place by place, each with its words', () => {
		const found = findsIn(
			{ lines, groups: [group(), { ...group(), id: 'b', lineIds: [9] }] },
			'dan',
		);
		expect(found.map(({ line, range, words }) => [line, range, words])).toEqual([
			[2, [0, 3], [0]],
			[2, [10, 13], [2]],
			[1, [4, 7], [1]],
			[3, [0, 3], [0]],
		]);
		expect(new Set(found.map(({ group }) => group))).toEqual(new Set(['a']));
		expect(findsIn(page, '')).toEqual([]);
	});
});

const NONE = at(0, 0, 0);
/** Lines with these texts, whose words have no places. */
const written = (...texts: string[]): Line[] =>
	texts.map((text, id) => ({
		...line(id, 0, []),
		text,
		words: text
			.trim()
			.split(/\s+/)
			.map((word) => ({ text: word, bbox: NONE })),
	}));

it('what was found in a line stands near its beginning in a tile', () => {
	/** The line as a tile shows it, with what was found in brackets. */
	const shown = (text: string, query: string): string[] => {
		const on = { lines: written(text), groups: [group({ lineIds: [0] })] };
		return linesWith(query, on).map(({ text, ranges }) =>
			ranges.reduceRight(
				(text, [from, to]) => `${text.slice(0, from)}[${text.slice(from, to)}]${text.slice(to)}`,
				text,
			),
		);
	};
	const line = 'pits omkring 300 pund zink, och 25 öre zink';
	expect(shown(line, 'zink')).toEqual(['…300 pund [zink], och 25 öre [zink]']);
	expect(shown(line, 'PITS')).toEqual(['[pits] omkring 300 pund zink, och 25 öre zink']);
	expect(shown(line, 'öre')).toEqual(['…och 25 [öre] zink']);
	expect(shown(line, 'silver')).toEqual([]);
	expect(shown('Riksarkivet', 'kivet')).toEqual(['Riksar[kivet]']);
	expect(shown('Landshövdingeembetets', 'embetets')).toEqual(['…[embetets]']);
	// It has a line's beginning where that is near, and none of a word that only follows.
	expect(shown('Tolf tecken pund', 'pund')).toEqual(['Tolf tecken [pund]']);
	expect(shown('Landshövdingeembetets kansli', 'embetets')).toEqual(['…[embetets] kansli']);
});

describe('a passage', () => {
	it('is found in an old spelling over the ends of lines, but for one in quotation marks', () => {
		const on = {
			lines: written('kom til Qwar¬', 'nen effter', 'solens nedgång'),
			groups: [group({ lineIds: [0, 1, 2] })],
		};
		const text = new PageText(on);
		const found = text.finds('kvarnen efter solens').flatMap(partsOfFind);
		expect(found.map(({ line, range }) => [line, range])).toEqual([
			[0, [8, 12]],
			[1, [0, 10]],
			[2, [0, 6]],
		]);
		// The last is copied with the end of its line.
		const asked = [
			'kvarnen efter',
			'"kvarnen efter"',
			'"qwarnen effter"',
			'"qwarnen effter\nsolens"',
		];
		expect(asked.map((query) => text.has(query))).toEqual([true, false, true, true]);
		expect(asked.map((query) => text.finds(query).map(({ how }) => how))).toEqual([
			['respelled'],
			[],
			[undefined],
			[undefined],
		]);
	});

	/** What of each line a find lies in, and which of its words. */
	const parts = (texts: string[], query: string, more: Partial<LineGroup> = {}) => {
		const lines = written(...texts);
		const groups = [group({ lineIds: lines.map(({ id }) => id), ...more })];
		return findsIn({ lines, groups }, query).map((find) =>
			partsOfFind(find).map(({ line, range, words }) => [texts[line]!.slice(...range), words]),
		);
	};

	it('goes on over the ends of its lines, whatever blanks are between its words', () => {
		const texts = ['Commendera, swarade  han', 'ney, och', 'gick sin wäg'];
		expect(parts(texts, 'swarade han ney,\n och')).toEqual([
			[
				['swarade  han', [1, 2]],
				['ney, och', [0, 1]],
			],
		]);
		expect(parts(texts, 'och')).toEqual([[['och', [1]]]]);
		expect(parts(texts, 'han ney, och gick')[0]).toHaveLength(3);
		expect(parts(texts, 'han n')).toEqual([
			[
				['han', [2]],
				['n', [0]],
			],
		]);
	});

	it('has a word that is broken between two lines as one', () => {
		const joined = [
			['swa', [1]],
			['rade', [0]],
		];
		expect(parts(['han swa¬', 'rade ney'], 'SWARADE')).toEqual([joined]);
		expect(parts(['han swa- ', 'rade ney'], 'swarade')).toEqual([joined]);
		expect(parts(['han swa=', 'rade ney'], 'swa= rade')).toEqual([joined]);
		expect(parts(['han swa¬', 'rade ney'], 'swa¬\nrade')).toEqual([joined]);
		expect(parts(['han swa¬', '  rade ney'], 'swarade')).toEqual([joined]);
		// Where the mark stands by itself, the word before it is whole.
		expect(parts(['han kom ¬', 'nu'], 'kom nu')).toHaveLength(1);
		expect(parts(['han kom ¬', 'nu'], 'komnu')).toEqual([]);
		// Behind a name, and between figures, the mark is its own.
		expect(parts(['Carl-', 'Gustaf'], 'carl- gustaf')).toHaveLength(1);
		expect(parts(['Carl-', 'Gustaf'], 'carlgustaf')).toEqual([]);
		expect(parts(['Anno 1688-', '1693'], '1688- 1693')).toHaveLength(1);
		expect(parts(['han swa-'], 'swa-')).toEqual([[['swa-', [1]]]]);
		// Its halves are found each by itself.
		expect(parts(['han swa¬', 'rade ney'], 'swa | rade ney')).toEqual([
			[['swa', [1]]],
			[['rade ney', [0, 1]]],
		]);
	});

	it('is shown in a tile line by line', () => {
		const on = { lines: written('han swa¬', 'rade ney'), groups: [group({ lineIds: [0, 1] })] };
		expect(linesWith('swarade', on).map(({ id, text, ranges }) => [id, text, ranges])).toEqual([
			[0, 'han swa¬', [[4, 7]]],
			[1, 'rade ney', [[0, 4]]],
		]);
		expect(new PageText(on).has('swarade ney')).toBe(true);
	});

	it('does not go from one row of a table to the next, nor from one block to another', () => {
		const rows = ['Rogh\t12 t:r', 'Korn\t8 t:r'];
		expect(parts(rows, 'rogh 12', { blockClass: 'Table' })).toEqual([[['Rogh\t12', [0, 1]]]]);
		expect(parts(rows, 't:r korn', { blockClass: 'Table' })).toEqual([]);
		const lines = written('swarade han', 'ney');
		const groups = [group({ lineIds: [0] }), { ...group({ lineIds: [1] }), id: 'b' }];
		expect(findsIn({ lines, groups }, 'han ney')).toEqual([]);
	});

	it('is found in a line with a letter that has no small form of its length', () => {
		expect(parts(['İ Anna', 'och Per'], 'och per')).toHaveLength(1);
		expect(parts(['İ anna', 'och Per'], 'anna och')).toHaveLength(1);
		expect(parts(['İ anna och'], 'anna')).toEqual([[['anna', [1]]]]);
	});
});

describe('a word that is to be replaced', () => {
	/** Of each find: what is marked in its first line, and whether that is a whole word, and one that is cut. */
	const words = (texts: string[], query: string, of?: Partial<LineGroup>) => {
		const lines = written(...texts);
		const groups = [group({ lineIds: lines.map(({ id }) => id), ...of })];
		return new PageText({ lines, groups })
			.words(query)
			.map(({ line, range, isWhole, isCut }) => [
				lines[line]!.text.slice(...range),
				isWhole ? 'whole' : 'part',
				...(isCut ? ['cut'] : []),
			]);
	};

	it('is told from a part of a longer one', () => {
		expect(words(['Kvarnen, kvarn. (Qwarn) 3kvarn'], 'kvarn')).toEqual([
			['Kvarn', 'part'],
			['kvarn', 'whole'],
			['Qwarn', 'whole'],
			['kvarn', 'part'],
		]);
	});

	it('is told where it goes over the end of a line, also where only a half of it was found', () => {
		expect(words(['han swa¬', 'rade ney'], 'swarade')).toEqual([['swa', 'whole', 'cut']]);
		expect(words(['han swa-', 'rade ney'], 'rade | ney')).toEqual([
			['rade', 'part', 'cut'],
			['ney', 'whole'],
		]);
		expect(words(['han swarade', 'ney'], 'swarade ney')).toEqual([['swarade', 'whole', 'cut']]);
		// It goes on in another block, or nobody knows where.
		expect(words(['han swa¬'], 'swa')).toEqual([['swa', 'whole', 'cut']]);
		expect(words(['han kom ¬', 'nu'], 'kom')).toEqual([['kom', 'whole']]);
	});

	it('is the one of several that was typed so', () => {
		expect(typedFor('"Kvarn" | Bro~', 'BRO')).toBe('Bro');
		expect(typedFor('"Kvarn" | Bro~', 'Kvarn')).toBe('Kvarn');
		expect(typedFor('Kvarn', 'qwarn')).toBe('Kvarn');
		expect(typedFor('', 'x')).toBe('');
	});
});
