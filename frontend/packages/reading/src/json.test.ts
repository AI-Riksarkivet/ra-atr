/** Answers in JSON: in the form that the app asks for, and near it, as models write it that no server holds to it. */
import { describe, expect, it } from 'vitest';
import { type About, type Block, blocksIn, splitBlocks } from './answer.ts';

const read = (answer: string, about: About = {}): Block[] =>
	splitBlocks(answer, { finish: 'stop', ...about });
/** What it is, and its lines. */
const shown = (blocks: readonly Block[]) => blocks.map(({ cls, lines }) => [cls, ...lines]);

const BOX = [100, 200, 900, 450];
/** Where that is on the page. */
const PLACE = [0.1, 0.2, 0.9, 0.45];
const asked = (...regions: object[]): string => JSON.stringify({ regions });
const text = (...lines: string[]) => ({ kind: 'Text', box: BOX, lines });
const table = (...rows: unknown[][]) => ({ kind: 'Table', box: BOX, rows });
/** An answer that ends inside its first region. */
const begun = (rest: string): string => asked(text()).replace('[]}]}', rest);

describe('an answer in the form that is asked for', () => {
	it('has no region for a page with nothing on it', () => {
		expect(read('{"regions": []}')).toEqual([]);
		expect(read('```json\n{\n  "regions": [ ]\n}\n```')).toEqual([]);
	});

	it('has a table by its cells, whatever is written in them', () => {
		const answer = asked(
			table(
				['Post', 'Rdr | öre', ''],
				['Lind & "Ek"', '1/2\n3/4', '\\ 5'],
				['---', '', ''],
				['# 5', '- 3', '```'],
			),
		);
		expect(shown(read(answer))).toEqual([
			['Table', 'Post\tRdr | öre\t', 'Lind & "Ek"\t1/2 3/4\t\\ 5', '---\t\t', '# 5\t- 3\t```'],
		]);
	});

	it.each([
		[[['Antal', '*', 'Pris', '*']], ['Antal\t*\tPris\t*']],
		[
			[
				['Johan', '*'],
				['Nils', '*'],
			],
			['Johan\t*', 'Nils\t*'],
		],
		[[['*Lars', 'Per*', 'x']], ['*Lars\tPer*\tx']],
		[[['$12^50', '$13']], ['$12^50\t$13']],
		[[['[a', 'b](/x)']], ['[a\tb](/x)']],
		[[['A3', '<!--', '...']], ['A3\t\t...']],
		// Those of one cell are taken away in it.
		[[['*Lars*', '**12**', '$5^{2}$']], ['Lars\t12\t5²']],
	])('takes no mark of one cell together with that of another: %j', (rows, lines) => {
		expect(shown(read(asked(table(...rows))))).toEqual([['Table', ...lines]]);
	});

	it('is a table where it has rows, and has a figure that stands without quotation marks', () => {
		const answer = asked({
			kind: 'Text',
			box: BOX,
			rows: [
				['År', 1734],
				['Summa', null],
			],
		});
		expect(shown(read(answer))).toEqual([['Table', 'År\t1734', 'Summa\t']]);
		// A row that is no list has one cell.
		expect(shown(read(asked({ ...table(), rows: ['Räkning', ['År', 'Summa']] })))).toEqual([
			['Table', 'Räkning', 'År\tSumma'],
		]);
	});

	it('has each line as it is written, and marks that reach over several', () => {
		const lines = ['12 \\', '**Kyrkans', 'räkning** för året', '', '$$', 'x^2', '$$'];
		expect(shown(read(asked(text(...lines))))).toEqual([
			['Text', '12 \\', 'Kyrkans', 'räkning för året', '\\[', 'x^2', '\\]'],
		]);
		expect(shown(read(asked(text('null', 'n'))))).toEqual([['Text', 'null', 'n']]);
	});

	it('takes the end of a cell for a mark that is only begun where the model still writes it', () => {
		const answer = asked(table()).replace('[]}]}', '[["12 $", "5 $');
		expect(shown(splitBlocks(answer))).toEqual([['Table', '12 $\t5']]);
		expect(shown(read(asked(table(['12 $', '5 $']))))).toEqual([['Table', '12 $\t5 $']]);
	});

	it('has a blank for each sign that no page has', () => {
		const answer = begun(String.raw`["en\frad\u0007med\bannat"]}]}`);
		expect(shown(read(answer))).toEqual([['Text', 'en rad med annat']]);
	});

	it.each([
		['of which nothing is there but its place', '', true, []],
		['whose line is being written', '["ett", "tv', true, ['ett', 'tv']],
		['whose next line is still to come', '["ett", ', true, ['ett']],
		['whose lines are all there', '["ett", "två"]', false, ['ett', 'två']],
		['whose text is no list and has ended', '"ett"', false, ['ett']],
		['whose text is no list and goes on', '"et', true, ['et']],
		['that has no text', 'null', false, []],
	])('is still open at a region %s: %j', (_, rest, isOpen, lines) => {
		expect(splitBlocks(begun(rest))).toEqual([{ cls: 'Text', box: PLACE, isOpen, lines }]);
	});

	it('has no region open but the last, and none once the model has ended', () => {
		const open = (answer: string, about?: About) =>
			splitBlocks(answer, about).map(({ isOpen }) => isOpen);
		const next = JSON.stringify(text('tre'));
		expect(open(begun(`["ett", ${next.slice(0, -3)}`))).toEqual([false, true]);
		expect(open(begun('["ett", "tv'), { finish: 'stop' })).toEqual([false]);
		const picture = asked({ kind: 'Picture', box: BOX }).slice(0, -2);
		expect(splitBlocks(picture)).toEqual([
			{ cls: 'Picture', box: PLACE, isOpen: false, lines: [] },
		]);
	});

	it('is a table from its first cell on', () => {
		// Two lines in a cell are one there.
		const answer = asked(table()).replace('[]}]}', String.raw`[["Rdr\nöre`);
		expect(shown(splitBlocks(answer))).toEqual([['Table', 'Rdr öre']]);
		expect(shown(splitBlocks(`${answer}", "Summa"], ["12`))).toEqual([
			['Table', 'Rdr öre\tSumma', '12'],
		]);
	});

	it('says of each letter where it stands', () => {
		const answer = asked(text('Lars', 'å "Ek"'), table(['År', '<b>12</b>'])).replace(
			'å',
			'\\u00e5',
		);
		for (const { lines } of blocksIn(answer, { finish: 'stop' }))
			for (const { text, at } of lines)
				for (const [i, place] of at.entries())
					expect(text[i]).toBe(place < 0 ? '\t' : answer[place]!.replace('\\', text[i]!));
	});

	it.each([
		['in thousandths, as it is asked for', [100, 200, 900, 450], PLACE],
		['as shares of the page, as some small models write it', [0.1, 0.2, 0.9, 0.45], PLACE],
		['at the very edge of it, in thousandths', [0, 0, 1000, 30], [0, 0, 1, 0.03]],
		['at the edge, where a model goes over it', [-20, 1e2, 500, 1040], [0, 0.1, 0.5, 1]],
		// What a server makes of such shares that takes nothing but whole numbers.
		['not at all: only zeros and ones are left', [0, 0, 1, 0], null],
		['not at all: only zeros and ones are left', [0, 0, 1, 1], null],
	])('says where a region stands %s', (_, box, place) => {
		expect(read(asked({ ...text('En rad'), box }))).toMatchObject([
			{ lines: ['En rad'], box: place },
		]);
	});
});

describe('an answer near that form', () => {
	const lines = ['mitt'];

	it.each([
		['its keys in another order', { box: BOX, kind: 'Text', lines }, PLACE],
		['its text before all else', { lines, kind: 'Text', box: BOX }, PLACE],
		['its place at the end', { kind: 'Text', lines, box: BOX }, PLACE],
		['a key more', { kind: 'Text', box: BOX, language: 'sv', lines }, PLACE],
		['a key more at the beginning', { id: 7, kind: 'Text', box: BOX, lines }, PLACE],
		['its text as one', { kind: 'Text', box: BOX, text: 'mitt' }, PLACE],
		['no kind', { kind: null, box: BOX, lines }, PLACE],
		['not even a word of its kind', { box: BOX, lines }, PLACE],
		['its kind by another name', { kind: 'paragraph', box: BOX, lines }, PLACE],
		['no place', { kind: 'Text', box: null, lines }, null],
		['not even a word of its place', { kind: 'Text', lines }, null],
		['too little of a place', { kind: 'Text', box: [1, 2], lines }, null],
		['a word among the numbers', { kind: 'Text', box: [100, 'x', 900, 450], lines }, null],
		['its place in a list more', { kind: 'Text', box: [BOX], lines }, PLACE],
		['its place in quotation marks', { kind: 'Text', box: BOX.map(String), lines }, PLACE],
		['its place by the names of the sides', { kind: 'Text', box: { left: 1 }, lines }, null],
		['its place by another name', { kind: 'Text', bbox_2d: BOX, lines }, PLACE],
		['its lines in a list more', { kind: 'Text', box: BOX, lines: [lines] }, PLACE],
		['its lines before an empty text', { kind: 'Text', box: BOX, lines, text: '' }, PLACE],
		['its lines behind an empty text', { kind: 'Text', box: BOX, text: '', lines }, PLACE],
		['its lines behind a table without rows', { kind: 'Text', box: BOX, rows: [], lines }, PLACE],
		['its text once more', { kind: 'Text', box: BOX, lines, text: 'mitt igen' }, PLACE],
	])('has the text of a region with %s', (_, region, place) => {
		const answer = asked(text('före'), region, text('efter'));
		expect(shown(read(answer))).toEqual([
			['Text', 'före'],
			['Text', 'mitt'],
			['Text', 'efter'],
		]);
		expect(read(answer)[1]!.box).toEqual(place);
		// And where all are like that.
		expect(shown(read(asked(region, region)))).toEqual([
			['Text', 'mitt'],
			['Text', 'mitt'],
		]);
	});

	it('has the rows of a table that has a place for lines, too', () => {
		for (const region of [
			{ ...table(['a', 'b']), lines: [] },
			{ kind: 'Table', box: BOX, lines: [], rows: [['a', 'b']] },
			{ kind: 'Table', box: BOX, lines: ['a b'], rows: [['a', 'b']] },
		])
			expect(shown(read(asked(region)))).toEqual([['Table', 'a\tb']]);
	});

	it.each([
		['a comma', '{"kind": "Text" "box": [100, 200, 900, 450] "lines": ["ett" "två"] "id": "a7"}'],
		['one behind the text', '{"text": "ett\\ntvå" "kind": "Text" "box": [100, 200, 900, 450]}'],
		['one in a table', '{"box": [100 200 900 450], "rows": [["ett" "två"] ["tre"]] "id": "a7"}'],
	])('has all of a region where %s was forgotten: %j', (_, region) => {
		const [block] = read(region);
		expect(block!.box).toEqual(PLACE);
		expect(block!.lines).toEqual(region.includes('rows') ? ['ett\ttvå', 'tre'] : ['ett', 'två']);
	});

	it('takes nothing for the text of a region that is none', () => {
		const region = '{"kind": "Text", "box": [100, 200, 900, 450], "text": , "language": "sv"}';
		expect(shown(read(region))).toEqual([['Text']]);
		const named = '{"kind": "Text", "box": [100, 200, 900, 450], "lines": ["Namn": "Anna"]}';
		expect(shown(read(named))).toEqual([['Text', 'Namn', 'Anna']]);
	});

	it('leaves out what has neither a text nor a kind and a place', () => {
		const answer = asked({ kind: 'Picture' }, { box: BOX }, { ...text('ett'), kind: 'Rubrik' });
		// A name that nobody knows is told as the model says it.
		expect(shown(read(answer))).toEqual([['Rubrik', 'ett']]);
	});

	it('has the regions of a list that stands alone, and a picture without a text', () => {
		const answer = JSON.stringify([
			{ kind: 'Picture', box: BOX, lines: [] },
			{ kind: 'Picture', box: BOX },
			{ kind: 'Text', box: BOX, lines: 'lång\nkort' },
		]);
		expect(shown(read(answer))).toEqual([['Picture'], ['Picture'], ['Text', 'lång', 'kort']]);
	});

	it('has all regions but the end of one whose list or text was not ended', () => {
		const region = (lines: string) => `{"kind": "Text", "box": [1, 2, 3, 4], "lines": ${lines}`;
		const answer = `{"regions": [${region('["ett", "två"}')}, ${region('["tre]}')}, ${region('["fyra"]')}, ${region('["fem"]}')}]}`;
		expect(shown(read(answer)).map(([, first]) => first)).toEqual(['ett', 'tre]},', 'fyra', 'fem']);
	});

	it('has nothing of what the model thinks', () => {
		const answer = asked(text('slut'));
		const draft = asked(text('utkast'));
		expect(shown(read(`<think>Utkast: ${draft}</think>\n${answer}`))).toEqual([['Text', 'slut']]);
		expect(shown(read(`Hela texten behövs.\n\nTitel: "Räkning\n\n${answer}`))).toEqual([
			['Text', 'slut'],
		]);
		for (const finish of [undefined, 'length'] as const)
			expect(read(`<think>Utkast: ${draft}`, { finish })).toEqual([]);
		// It has ended, and nothing else comes.
		expect(shown(read(`<think>\n${answer}`))).toEqual([['Text', 'slut']]);
	});
});

describe('an answer that is not in that form', () => {
	const ENDS = [undefined, 'stop', 'length', 'stopped'] as const;

	it.each([
		'[[oläsligt]] Protokoll hållet den 3 maj.\n\nNärvarande: alla.',
		'["Ja", sade han.]\n\nMer text',
		'{Bilaga}\n\n"regions" är ett ord',
		'```json\n{\n  "namn": "Lars",\n  "ort": "Nora"\n}\n```\nEfter koden',
		'{"text": "Lars"}\n{"lines": 12}',
	])('has all of its text: %j', (answer) => {
		const words = answer.match(/\p{L}+/gu)!.filter((word) => word !== 'json');
		for (const finish of ENDS) {
			const said = read(answer, { finish }).flatMap(({ lines }) => lines);
			expect(said.join(' ').match(/\p{L}+/gu)).toEqual(words);
		}
	});

	it('shows nothing of its beginning before the first text comes', () => {
		const whole = JSON.stringify({ regions: [text('ett')] }, null, 2);
		const first = whole.indexOf('"lines"');
		for (let to = 1; to < first; to++)
			for (const finish of [undefined, 'length', 'stopped'] as const)
				expect(read(whole.slice(0, to), { finish })).toEqual([]);
		// As long as it may go on. A page may have a brace on it and nothing else.
		expect(shown(read('{'))).toEqual([['Text', '{']]);
	});

	it('is shown as the model wrote it where nobody can tell what its text is', () => {
		const answer = '{"regions": [{"type": "paragraph", "content": "Lars Persson i Nora"}]}';
		expect(shown(read(answer))).toEqual([['Text', answer]]);
		const long = answer.replace('Nora', 'Nora och hans hustru '.repeat(20));
		expect(shown(read(long, { finish: 'stopped' })).join()).toContain('Lars Persson i Nora');
	});
});
