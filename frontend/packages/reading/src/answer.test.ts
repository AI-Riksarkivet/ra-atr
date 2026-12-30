/** The answers here are made up, in the forms of answers that the named models gave to real pages. */
import { describe, expect, it } from 'vitest';
import { type About, type Block, blocksIn, splitBlocks } from './answer.ts';
import { answerOf, PROMPT } from './dialect.ts';

/** What takes long because of others does so once; what is slow by itself is so every time. */
const ON_A_BUSY_COMPUTER = { retry: 2 };

const read = (answer: string, about: About = {}): Block[] =>
	splitBlocks(answer, { finish: 'stop', ...about });
/** What it is, and its lines. */
const shown = (blocks: readonly Block[]) => blocks.map(({ cls, lines }) => [cls, ...lines]);

const TITLE = [0.1, 0.05, 0.9, 0.1];
const TEXT = [0.1, 0.2, 0.9, 0.4];

/** The page as ra-atr asks a model of any maker for it (`regions.ts`). */
const AS_ASKED = {
	regions: [
		{ kind: 'Title', box: [100, 50, 900, 100], lines: ['# Protokoll'] },
		{
			kind: 'Text',
			box: [100, 200, 900, 400],
			lines: ['Närvarande vid sammanträdet<sup>1</sup>', 'herr *Lind* och herr Ek.'],
		},
		{
			kind: 'Table',
			box: [100, 500, 900, 800],
			rows: [
				['År', 'Summa'],
				['1734', '12'],
			],
		},
	],
};

/** One page as each model writes it: a title, a text of two lines and a table. */
const FORMS: Record<string, string> = {
	'a page reader of this project': `<x_0.1><y_0.05>Protokoll<x_0.9><y_0.1><class_Title><x_0.1><y_0.2>Närvarande vid sammanträdet<sup>1</sup>
herr Lind och herr Ek.<x_0.9><y_0.4><class_Text><x_0.1><y_0.5>\\begin{tabular}{cc}
År & Summa\\\\
1734 & 12\\\\
\\end{tabular}<x_0.9><y_0.8><class_Table>`,
	LightOnOCR: `![title](100,50,900,100) # Protokoll

![text](100,200,900,400) Närvarande vid sammanträdet $^{1}$
herr *Lind* och herr Ek.

![table](100,500,900,800) <table border="1"><thead><tr style="text-align: right;"><th>År</th><th>Summa</th></tr></thead><tbody><tr><td>1734</td><td>12</td></tr></tbody></table>`,
	'DeepSeek-OCR': `<|ref|>title<|/ref|><|det|>[[100, 50, 900, 100]]<|/det|>
# Protokoll${'  '}

<|ref|>text<|/ref|><|det|>[[100, 200, 900, 400]]<|/det|>
Närvarande vid sammanträdet \\( ^{1} \\)
herr Lind och herr Ek.${'  '}

<|ref|>table<|/ref|><|det|>[[100, 500, 900, 800]]<|/det|>
<table><tr><td>År</td><td>Summa</td></tr><tr><td>1734</td><td>12</td></tr></table><｜end▁of▁sentence｜>`,
	'DeepSeek-OCR without its tokens': `title[[100, 50, 900, 100]]
# Protokoll

text[[100, 200, 900, 400]]
Närvarande vid sammanträdet \\(^{1}\\)
herr Lind och herr Ek.

table[[100, 500, 900, 800]]
<table><tr><td>År</td><td>Summa</td></tr><tr><td>1734</td><td>12</td></tr></table>`,
	'Unlimited-OCR': `<|det|>title [100, 50, 900, 100]<|/det|>Protokoll
<|det|>text [100, 200, 900, 400]<|/det|>Närvarande vid sammanträdet \\( ^{1} \\)
herr Lind och herr Ek.
<|det|>table [100, 500, 900, 800]<|/det|><table><tr><td>År</td><td>Summa</td></tr><tr><td>1734</td><td>12</td></tr></table>`,
	'Unlimited-OCR-2': `<PAGE><BLOCK>title<LEVEL1>[100, 50, 900, 100]<FORK>Protokoll
<BLOCK>text[100, 200, 900, 400]<FORK>Närvarande vid sammanträdet $ ^{1} $
herr Lind<MERGE> och herr Ek.
<BLOCK>table[100, 500, 900, 800]<FORK><table><tr><td>År</td><td>Summa</td></tr><tr><td>1734</td><td>12</td></tr></table>`,
	Surya: `<|Section-Header|><|100|><|50|><|900|><|100|><h1>Protokoll</h1><|Text|><|100|><|200|><|900|><|400|><p>Närvarande vid sammanträdet<sup>1</sup><br/>herr <i>Lind</i> och herr Ek.</p><|Table|><|100|><|500|><|900|><|800|><table><tr><th>År<th>Summa<tr><td>1734<td>12</table>`,
	Docling: `<doctag><title><loc_50><loc_25><loc_450><loc_50>Protokoll</title>
<text><loc_50><loc_100><loc_450><loc_200>Närvarande vid sammanträdet $^{1}$
herr Lind och herr Ek.</text>
<otsl><loc_50><loc_250><loc_450><loc_400><ched>År<ched>Summa<nl><fcel>1734<fcel>12<nl></otsl>
</doctag><|end_of_text|>`,
	Chandra: `<div data-bbox="100 50 900 100" data-label="Section-Header"><h1>Protokoll</h1></div>
<div data-bbox="100 200 900 400" data-label="Text"><p>Närvarande vid sammanträdet<sup>1</sup><br/>herr <i>Lind</i> och herr Ek.</p></div>
<div data-bbox="100 500 900 800" data-label="Table"><table border="1"><tr><th>År</th><th>Summa</th></tr><tr><td>1734</td><td>12</td></tr></table></div>`,
	'dots.ocr': JSON.stringify([
		{ bbox: [200, 150, 1800, 300], category: 'Section-header', text: '# Protokoll' },
		{
			bbox: [200, 600, 1800, 1200],
			category: 'Text',
			text: 'Närvarande vid sammanträdet¹\nherr *Lind* och herr Ek.',
		},
		{
			bbox: [200, 1500, 1800, 2400],
			category: 'Table',
			text: '<table><tr><td>År</td><td>Summa</td></tr><tr><td>1734</td><td>12</td></tr></table>',
		},
	])
		.replaceAll('":', '": ')
		.replaceAll(',"', ', "')
		.replaceAll(/,(?=\d)/g, ', '),
	'a model that is asked for regions': JSON.stringify(AS_ASKED),
	'a model that is asked for regions, on lines of their own,': `\`\`\`json\n${JSON.stringify(AS_ASKED, null, 2)}\n\`\`\``,
};
/** The size of the picture, in whose pixels one of them counts. */
const SIZE = { width: 2000, height: 3000 };

describe.each(Object.entries(FORMS))('a page as %s writes it', (_, answer) => {
	const blocks = read(answer, { size: SIZE });

	it('has its blocks, each with its class, its place and its lines', () => {
		expect(shown(blocks)).toEqual([
			['Title', 'Protokoll'],
			['Text', 'Närvarande vid sammanträdet¹', 'herr Lind och herr Ek.'],
			['Table', 'År\tSumma', '1734\t12'],
		]);
		for (const [i, box] of [TITLE, TEXT, [0.1, 0.5, 0.9, 0.8]].entries())
			box.forEach((side, k) => expect(blocks[i]!.box![k]).toBeCloseTo(side, 2));
		expect(blocks.some(({ isOpen }) => isOpen)).toBe(false);
	});

	it('shows nothing but text while it is written, and takes back no block', () => {
		let [most, before]: [number, Block[]] = [0, []];
		for (let end = 1; end < answer.length; end++) {
			// The corners of the page readers of this project are single tokens: they come whole.
			if (/<(?:[xy]_[\d.]*|[xy]?)$/.test(answer.slice(0, end))) continue;
			const now = splitBlocks(answer.slice(0, end), { size: SIZE });
			const text = now.flatMap(({ lines }) => lines).join('\n');
			expect(text, `at ${end}`).not.toMatch(
				/[<>|$\\{}[\]*#"]|\d{3},|_|\bbbox|\b(?:title|text|table)\b/,
			);
			expect(now.length, `at ${end}`).toBeGreaterThanOrEqual(most);
			// What is closed stays as it is.
			const closed = before.slice(0, -1);
			expect(now.slice(0, closed.length), `at ${end}`).toEqual(closed);
			expect(now.slice(0, -1).every(({ isOpen }) => !isOpen)).toBe(true);
			[most, before] = [now.length, now];
		}
		expect(most).toBe(3);
	});

	it('shows a text as far as it is written', () => {
		const end = answer.indexOf('vid sammanträdet') + 'vid samm'.length;
		const { lines, isOpen } = splitBlocks(answer.slice(0, end), { size: SIZE }).at(-1)!;
		expect([lines, isOpen]).toEqual([['Närvarande vid samm'], true]);
	});

	it('has every character where the model wrote it', () => {
		for (const { lines } of blocksIn(answer, { finish: 'stop', size: SIZE }))
			for (const { text, at } of lines)
				for (const [i, place] of at.entries())
					if (/[\p{L}\d]/u.test(text[i]!) && !/[¹]/.test(text[i]!))
						expect(answer[place], `${text[i]} in ${text}`).toBe(text[i]);
	});
});

describe('a model that says where it reads', () => {
	it('has the text beside its blocks as well', () => {
		const answer = `51.

<div data-bbox="1 1 9 9" data-label="Text"><p>ett</p></div>
En rad utan plats.
<div data-bbox="1 1 9 9" data-label="Text"><p>två</p></div>
Slut.`;
		expect(shown(read(answer))).toEqual([
			['Text', '51.'],
			['Text', 'ett'],
			['Text', 'En rad utan plats.'],
			['Text', 'två'],
			['Text', 'Slut.'],
		]);
		for (const { lines } of blocksIn(answer, { finish: 'stop' }))
			for (const { text, at } of lines)
				expect(at.map((place) => answer[place]).join('')).toBe(text);
	});

	it('takes a block to its end, whatever is in it', () => {
		const answer = `<div data-bbox="1 1 9 9" data-label="Text"><div>ett</div><p>två</p></div>
<img data-bbox="1 1 9 9" alt="A lion"/><p>Bredvid.</p>`;
		expect(shown(read(answer))).toEqual([
			['Text', 'ett', 'två'],
			['Picture'],
			['Text', 'Bredvid.'],
		]);
	});

	it('is told what a block is by its label, by its class, or by its tag', () => {
		const answer = `<h2 data-bbox="1 1 9 9">§ 1</h2>
<p class="Page-Header" data-bbox="1 1 9 9">Sida</p>
<table data-bbox="1 1 9 9"><tr><td>a</td><td>b</td></tr></table>
<div data-bbox="1 1 9 9">x</div>`;
		expect(shown(read(answer))).toEqual([
			['Section-header', '§ 1'],
			['Page-header', 'Sida'],
			['Table', 'a\tb'],
			['Text', 'x'],
		]);
	});

	it('has no place where the numbers are missing', () => {
		const answer =
			'<p data-bbox="">ett</p><p data-bbox="1 2">två</p><p data-bbox="0 0 500 1000">tre</p>';
		expect(read(answer).map(({ box }) => box)).toEqual([null, null, [0, 0, 0.5, 1]]);
	});

	it('names what is inside a block with it, not as one of its own', () => {
		const answer = `<div data-bbox="0 0 500 500" data-label="Picture"><img alt="A lion" data-bbox="1 1 9 9"/><p>Lejonet</p></div><p data-bbox="0 600 500 700">Under bilden</p>`;
		expect(shown(read(answer))).toEqual([
			['Picture', 'Lejonet'],
			['Text', 'Under bilden'],
		]);
		const tags = `<picture><loc_1><loc_1><loc_9><loc_9><caption><loc_1><loc_8><loc_9><loc_9>Lejonet</caption></picture>
<text><loc_1><loc_20><loc_9><loc_30>Under bilden</text>
<caption><loc_1><loc_40><loc_9><loc_50>Tabell 1</caption>`;
		expect(shown(read(tags))).toEqual([
			['Picture', 'Lejonet'],
			['Text', 'Under bilden'],
			['Caption', 'Tabell 1'],
		]);
	});

	it('gives its blocks the names that others have for them, and keeps one that nobody knows', () => {
		const kinds = [
			'sub_title',
			'page_number',
			'list',
			'image_caption',
			'aside_text+',
			'Marginal note',
			'stamp duty',
		];
		const answer = kinds.map((kind) => `![${kind}](1,1,9,9) x`).join('\n\n');
		expect(read(answer).map(({ cls }) => cls)).toEqual([
			'Section-header',
			'Page-number',
			'List-item',
			'Caption',
			'Text',
			'Marginalia',
			'stamp duty',
		]);
	});

	it('goes by the mark of a heading where every heading is a title', () => {
		const answer = ['# Protokoll', '## § 1', '# § 2']
			.map((text) => `![title](1,1,9,9) ${text}`)
			.join('\n\n');
		expect(shown(read(answer))).toEqual([
			['Title', 'Protokoll'],
			['Section-header', '§ 1'],
			['Title', '§ 2'],
		]);
		const levels =
			'<BLOCK>title<LEVEL1>[1,1,9,9]<FORK>Protokoll\n<BLOCK>title<LEVEL2>[1,1,9,9]<FORK>§ 1';
		expect(shown(read(levels))).toEqual([
			['Title', 'Protokoll'],
			['Section-header', '§ 1'],
		]);
	});

	it('has one title where none is called so: the first of the largest headings', () => {
		const answer = ['# 12 i raden', '<h2>I</h2>', '<h1>Protokoll</h1>', '<h1>§ 1</h1>']
			.map(
				(text, i) =>
					`<p data-bbox="1 1 9 9" class="${i > 0 ? 'Section-Header' : 'Text'}">${text}</p>`,
			)
			.join('');
		expect(shown(read(answer))).toEqual([
			['Text', '12 i raden'],
			['Section-header', 'I'],
			['Title', 'Protokoll'],
			['Section-header', '§ 1'],
		]);
	});

	it('has what is written on a picture, not what it says about it', () => {
		const answer =
			'![header_image](1,1,9,9) logo "Riksarkivet"\n\n![image](1,1,9,9) \n\n![text](1,1,9,9) han sade "nej"';
		expect(shown(read(answer))).toEqual([
			['Picture', 'Riksarkivet'],
			['Picture'],
			['Text', 'han sade "nej"'],
		]);
	});

	it('has one box around the parts of a block', () => {
		const [block] = read('text[[100, 200, 300, 400], [50, 500, 200, 600]]\nx');
		expect(block!.box!.map((side) => Math.round(side * 100))).toEqual([5, 20, 30, 60]);
	});

	it('has no places in the pixels of a picture whose size nobody knows', () => {
		const answer =
			'[{"bbox": [1, 2, 3, 4], "category": "Text", "text": "ett \\"två\\" tre\\\\fyra"}]';
		expect(read(answer)).toEqual([
			{ cls: 'Text', box: null, isOpen: false, lines: ['ett "två" tre\\fyra'] },
		]);
	});

	it('has its text by the signs of JSON, and nothing for a picture', () => {
		const answer = String.raw`[{"bbox": [1, 2, 3, 4], "category": "Picture"}, {"bbox": [1, 2, 3, 4], "category": "Text", "text": "ett\r\nl\u00e5ng\/kort"}]`;
		expect(shown(read(answer))).toEqual([['Picture'], ['Text', 'ett', 'lång/kort']]);
	});

	it('keeps a sign at the end of its text once it is done', () => {
		expect(shown(read('<|det|>text [1, 1, 9, 9]<|/det|>5 <'))).toEqual([['Text', '5 <']]);
	});

	it('has no block for a page with nothing on it', () => {
		expect(read('<div data-bbox="0 0 1000 1000" data-label="Blank-Page"></div>')).toEqual([]);
	});
});

describe('a model that gives only the text', () => {
	it('has its headings, paragraphs, lists and tables, without places', () => {
		const blocks = read(`# Protokoll

Närvarande: **herr Lind**
och herr Ek.

## § 1

- Ansökan
- Beslut
  som följer

| År | Summa |
| :--- | ---: |
| 1734 | 12 |

$$\\sum_{i} x_i$$

<table><tr><td>Lod</td><td>3</td></tr></table>
Slut.`);
		expect(shown(blocks)).toEqual([
			['Title', 'Protokoll'],
			['Text', 'Närvarande: herr Lind', 'och herr Ek.'],
			['Section-header', '§ 1'],
			['List-item', '- Ansökan', '- Beslut', 'som följer'],
			['Table', 'År\tSumma', '1734\t12'],
			['Formula', '\\[\\sum_{i} x_i\\]'],
			['Table', 'Lod\t3'],
			['Text', 'Slut.'],
		]);
		expect(blocks.some(({ box, start }) => box || start)).toBe(false);
	});

	it('takes back nothing of what it has closed while it is written', () => {
		const answer = `# Protokoll

Närvarande: $^{a}$ herr Lind och
12 andra.$$

- Ansökan

- Beslut

1. Ett

2. Två

| År | Summa |
| 1734 | 12 |

$$\\sum_{i} x_i$$

<table><tr><td>Lod</td><td>3</td></tr></table>
Slut.`;
		const whole = read(answer);
		expect(whole.map(({ cls }) => cls)).toEqual([
			'Title',
			'Text',
			'List-item',
			'Table',
			'Formula',
			'Table',
			'Text',
		]);
		let most = 0;
		for (let end = 1; end < answer.length; end++) {
			const now = splitBlocks(answer.slice(0, end));
			expect(now.length, `at ${end}`).toBeGreaterThanOrEqual(most);
			expect(now.slice(0, -1), `at ${end}`).toEqual(whole.slice(0, Math.max(0, now.length - 1)));
			most = now.length;
		}
	});

	it('has one title, the first of the largest headings', () => {
		expect(shown(read('## I\n\n# Protokoll\n\n# § 1'))).toEqual([
			['Section-header', 'I'],
			['Title', 'Protokoll'],
			['Section-header', '§ 1'],
		]);
		expect(shown(read('## § 1\n## § 2'))).toEqual([
			['Section-header', '§ 1'],
			['Section-header', '§ 2'],
		]);
		expect(shown(read('<h2>§ 1</h2><p>Ett.</p>'))).toEqual([
			['Section-header', '§ 1'],
			['Text', 'Ett.'],
		]);
	});

	it('has each table by itself, and what follows it', () => {
		const answer = `<table><tr><td>a</td></tr></table><table><tr><td>b</td></tr></table>
| c | d |

$$\\begin{array}{ll} x^{\\infty} & 2 \\\\ \\end{array}$$
Slut.`;
		expect(shown(read(answer))).toEqual([
			['Table', 'a'],
			['Table', 'b'],
			['Table', 'c\td'],
			['Table', 'x^{\\infty}\t2'],
			['Text', 'Slut.'],
		]);
	});

	it('keeps a number at its end once it is done', () => {
		expect(shown(read('Summa\n12.'))).toEqual([['Text', 'Summa', '12.']]);
	});

	it('has the rows of a table without a line of dashes', () => {
		expect(shown(read('| Remi: | 3. |  |\n| Trinit: | 11. | 7 |'))).toEqual([
			['Table', 'Remi:\t3.\t', 'Trinit:\t11.\t7'],
		]);
	});

	it.each(['\r\n', '\r', '\u2028'])('takes %j for the end of a line', (end) => {
		const answer = ['# Brev', '', 'Käre broder', 'jag hafwer', '', '| a | b |', '| c | d |'];
		expect(shown(read(answer.join(end)))).toEqual(shown(read(answer.join('\n'))));
	});

	it('keeps the first lines of a page that stand between two rules', () => {
		const page = '---\nDatum: 12 maj 1882\nOrt: Falun\n---\nKäre broder';
		const lines = splitBlocks(page).flatMap((block) => block.lines);
		for (const line of ['Datum: 12 maj 1882', 'Ort: Falun', 'Käre broder'])
			expect(lines).toContain(line);
	});

	it('takes a number that stands alone for no list', () => {
		expect(shown(read('21. Om någon'))).toEqual([['Text', '21. Om någon']]);
		expect(shown(read('1. Om någon\n\n2. Om ingen'))).toEqual([
			['List-item', '1. Om någon', '2. Om ingen'],
		]);
	});

	it.each([
		['what it says of the page first', '---\nprimary_language: sv\nis_table: False\n---\n\nHej'],
		['what it thinks first', '<think>Is this Swedish?\n\nYes.</think>\n\nHej'],
		['the end of what it thought', 'Is this Swedish? Yes.\n</think>\n\nHej'],
		['the fence around it', '```markdown\nHej\n```'],
		[
			'the page of HTML around it',
			'```html\n<html><head><title>x</title></head><body>\n<p>Hej</p></body></html>\n```',
		],
	])('is shown without %s', (_, answer) => {
		expect(shown(read(answer))).toEqual([['Text', 'Hej']]);
		for (let end = 1; end < answer.length; end++) {
			const now = splitBlocks(answer.slice(0, end));
			if (!answer.startsWith('Is'))
				expect('Hej', `at ${end}`).toContain(now.flatMap(({ lines }) => lines).join('\n'));
		}
	});

	it('has text where every new line begins like a mark', () => {
		expect(shown(read('text\n[1] Se not.\n<3 lod'))).toEqual([
			['Text', 'text', '[1] Se not.', '<3 lod'],
		]);
	});

	it('is still writing its last block', () => {
		expect(splitBlocks('Ett.\n\nTvå')).toEqual([
			{ cls: 'Text', box: null, isOpen: false, lines: ['Ett.'] },
			{ cls: 'Text', box: null, isOpen: true, lines: ['Två'] },
		]);
	});
});

describe('a region', () => {
	const region = { isRegion: true };

	it('has all that a model without places wrote about it, as one block', () => {
		expect(read('## § 1\n\nEtt.\n\nTvå.', region)).toEqual([
			{ cls: 'Text', box: [0, 0, 1, 1], isOpen: false, lines: ['§ 1', 'Ett.', 'Två.'] },
		]);
		expect(shown(read('# Ett', region))).toEqual([['Title', 'Ett']]);
	});

	it('is a table where a person said so', () => {
		const about = { isRegion: true, asTable: true };
		expect(shown(read('| a | b |\n| c | d |', about))).toEqual([['Table', 'a\tb', 'c\td']]);
		expect(shown(read('<table><tr><td>a</td><td>b</td></tr></table>', about))).toEqual([
			['Table', 'a\tb'],
		]);
		expect(shown(read('Råg 4\n\nKorn 5', about))).toEqual([['Table', 'Råg 4', 'Korn 5']]);
	});

	it('has the place of a block that a page reader of this project has begun', () => {
		expect(splitBlocks('<x_0.1><y_0.2>Kära', region)).toEqual([
			{ cls: null, box: null, start: [0.1, 0.2], isOpen: true, lines: ['Kära'] },
		]);
	});

	it('has the blocks of a model that says where they are', () => {
		expect(read('![text](0,0,1000,500) ett\n\n![text](0,500,1000,1000) två', region)).toHaveLength(
			2,
		);
	});

	it('has the rows of a table among other lines, where nothing says its place', () => {
		const regions = [
			{ kind: 'Text', lines: ['ett', 'två'] },
			{
				kind: 'Table',
				rows: [
					['a', 'b\nc'],
					['d', 'e'],
				],
			},
			{ kind: 'Text', lines: ['tre'] },
		];
		expect(read(JSON.stringify({ regions }), region)).toEqual([
			{
				cls: 'Text',
				box: [0, 0, 1, 1],
				isOpen: false,
				lines: ['ett', 'två', 'a\tb c', 'd\te', 'tre'],
			},
		]);
	});

	it('has a block without a place on all of the picture, beside one that has its own', () => {
		const blocks = read('Rubrik\n\n![text](0,0,1000,500) ett', region);
		expect(blocks.map(({ box }) => box)).toEqual([
			[0, 0, 1, 1],
			[0, 0, 1, 0.5],
		]);
	});

	it('has every character where the model wrote it', () => {
		const answer = 'Ett.\n\nTvå **tre**.';
		const [block] = blocksIn(answer, { finish: 'stop', ...region });
		for (const { text, at } of block!.lines)
			expect(at.map((place) => answer[place]).join('')).toBe(text);
	});

	it('that has nothing on it has no block', () => {
		expect(read('', region)).toEqual([]);
	});
});

describe('an answer that did not end by itself', () => {
	const LISTED = '{"kind": "Text", "box": [1, 1, 9, 9], "lines": [';

	it('is without what it says again and again', () => {
		const again = 'och de måtte, at de kunne, ';
		const answer = `Först detta, ${again.repeat(200)}och de`;
		const [block] = splitBlocks(answer, { finish: 'length' });
		expect(block).toMatchObject({ isOpen: true, lines: [`Först detta, ${again.trim()}`] });
		// One that was done has written it on purpose.
		expect(read('dito dito dito dito')[0]!.lines).toEqual(['dito dito dito dito']);
	});

	// All of it is read anew with every few letters that come.
	it.each([' ', '\t', '\n', '0', '_', '. ', '& ', '\\\\ ', '| ', '<br>', '**'])(
		'holds nothing up where it goes on with %j without end',
		ON_A_BUSY_COMPUTER,
		(again) => {
			const written = `Kyrkans räkning ${again.repeat(6000 / again.length)}`;
			const began = performance.now();
			for (const answer of [written, `<x_0.1><y_0.1>${written}`, `${LISTED}"${written}`])
				splitBlocks(answer);
			// It takes some thousandths of a second. With one careless expression it took six seconds.
			expect(performance.now() - began).toBeLessThan(1000);
		},
	);

	// As long as an answer gets.
	it.each(['\r', '_a ', '![', '![a](', '~~a ', '\\('])(
		'holds nothing up with %j to its limit',
		ON_A_BUSY_COMPUTER,
		(sign) => {
			const began = performance.now();
			splitBlocks(sign.repeat(40_000 / sign.length));
			// It took nine seconds with the first of them.
			expect(performance.now() - began).toBeLessThan(1000);
		},
	);

	it(
		'holds nothing up where it begins one region after the other without end',
		ON_A_BUSY_COMPUTER,
		() => {
			const began = performance.now();
			splitBlocks(LISTED.repeat(2500));
			// Some hundredths of a second. It took three seconds while each was looked through to the end of the answer.
			expect(performance.now() - began).toBeLessThan(1000);
		},
	);

	it('is open at its end', () => {
		const answer =
			'<div data-bbox="1 1 9 9" data-label="Text"><p>ett</p></div>\n<div data-bbox="1 1 9 9" data-label="Text"><p>två';
		for (const finish of ['length', 'stopped'] as const)
			expect(splitBlocks(answer, { finish }).map(({ isOpen }) => isOpen)).toEqual([false, true]);
		expect(read(answer).map(({ isOpen }) => isOpen)).toEqual([false, false]);
		// Nor is a block that has ended.
		expect(splitBlocks(`${answer}</p></div>`, { finish: 'length' }).at(-1)!.isOpen).toBe(false);
	});
});

it('answerOf has what follows the prompt, without the marks of its beginning and its end', () => {
	expect(answerOf(`<s>${PROMPT}<x_0.1>Kära</s><pad><pad>`)).toBe('<x_0.1>Kära');
	expect(answerOf('<x_0.1>Kära</s>')).toBe('<x_0.1>Kära');
});
