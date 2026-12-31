import { describe, expect, it } from 'vitest';
import { hasLostTheText, hasRunAway, hasRunAwayOnPage, keptOf } from './loops.ts';
import { MOST_CELLS } from './tables.ts';

const kept = (text: string) => text.slice(0, keptOf(text)).trimEnd();

describe('keptOf', () => {
	it('keeps one copy of what a text that was cut short ends in', () => {
		expect(kept('1: Ducath . . . . . . . . .')).toBe('1: Ducath .');
		expect(kept('Summa ................')).toBe('Summa .');
		expect(kept('och så damn. damn. damn. damn. da')).toBe('och så damn.');
		expect(kept('Herz – die die die die die')).toBe('Herz – die');
		expect(kept('Protokoll\nWerne\nWerne\nWerne\nWerne\nWer')).toBe('Protokoll\nWerne');
	});
	it('finds a piece as long as several rows of a table', () => {
		const rows = ['Remi', 'Trinit', 'Crucis', 'Lucia']
			.map((name, i) => `<tr><td>${name}</td><td>${7 * i}</td><td></td><td>${31 * i}</td></tr>`)
			.join('');
		const text = kept(`<table>${rows.repeat(9)}<tr><td>Re`);
		expect(Array.from(text.matchAll(/<tr><td>(\w+)/g), ([, name]) => name)).toEqual([
			'Remi',
			'Trinit',
			'Crucis',
			'Lucia',
		]);
	});
	it('does not stop inside a word', () => {
		expect(kept('hos Johan an an an an an an')).toBe('hos Johan an');
		expect(kept('till en man och hans och hans och hans')).toBe('till en man och hans');
		expect(kept(`Rader: ${'<i>ett två</i>'.repeat(4)}`)).toBe('Rader: <i>ett två</i>');
	});
	it('keeps a text that ends in no loop', () => {
		for (const text of ['', 'dito dito', 'Eric Jansson 1882', '1000000', 'ja ja ja'])
			expect(kept(text)).toBe(text);
	});
});

describe('hasRunAway', () => {
	it('tells a loop only when no page would have so many copies', () => {
		expect(hasRunAway(`Summa ${'. '.repeat(10)}`)).toBe(false);
		expect(hasRunAway(`Summa ${'. '.repeat(12)}`)).toBe(true);
		expect(hasRunAway(`${'och hans '.repeat(11)}`)).toBe(true);
		expect(hasRunAway('dito dito dito dito dito')).toBe(false);
	});
	it('does not take a loop for one that the text went on from', () => {
		expect(hasRunAway(`Summa ${'. '.repeat(30)}12`)).toBe(false);
	});
});

describe('hasLostTheText', () => {
	const numbers = ['160', '16', '1', '2', '1600', '26', '360', '6'];
	/** What Swemotron-HTR wrote after three lines: no two pieces of it are alike. */
	const babble = Array.from({ length: 200 }, (_, i) => numbers[(i * i + (i >> 2)) % 8]).join(' ');
	const begun = '<x_0.1><y_0.1>Tre hästar gingo öfver bron mot staden';

	it('tells a model that goes on with the same few words, in whichever order', () => {
		expect(hasRunAway(babble)).toBe(false);
		expect(hasLostTheText(`${begun}\n${babble}`)).toBe(true);
		expect(hasRunAwayOnPage(`${begun}\n${babble}`)).toBe(true);
		expect(hasLostTheText(`${begun}\n${babble.slice(0, 200)}`)).toBe(false);
	});

	it('does not take a list, a table or an earlier block for it', () => {
		const list = Array.from({ length: 80 }, (_, i) => `${i + 1}. dito . . . . 1 „ – „`).join('\n');
		expect(hasLostTheText(`<x_0.1><y_0.1>${list}`)).toBe(false);
		expect(hasLostTheText(`<x_0.1><y_0.1>\\begin{tabular}{cc}${babble}`)).toBe(false);
		expect(hasLostTheText(`${begun} ${babble}<x_0.9><y_0.9><class_Text>\n\n${begun}`)).toBe(false);
		// Only of the page readers' own answers is it known.
		expect(hasLostTheText(babble)).toBe(false);
	});

	it('keeps what was written before, also the sum that a line ends in', () => {
		const text = kept(`${begun}\n${babble}`);
		expect(text.startsWith(`${begun}\n`)).toBe(true);
		expect(text.length).toBeLessThan(begun.length + 40);
		expect(kept(`${begun}\nSumma 160\n${babble}`)).toContain('Summa 160');
	});

	it('counts the words of the block alone, and leaves the one before as it is', () => {
		const before = `${begun}<x_0.9><y_0.2><class_Text>\n\n`;
		const words = babble.split(' ');
		const of = (count: number) => `${before}<x_0.1><y_0.3>${words.slice(0, count).join(' ')}`;
		expect(hasLostTheText(of(119))).toBe(false);
		expect(hasLostTheText(of(120))).toBe(true);
		expect(kept(of(120)).startsWith(`${before}<x_0.1><y_0.3>160`)).toBe(true);
	});
});

describe('hasRunAwayOnPage', () => {
	const row = '<tr><td>dito</td><td>"</td><td>Åker</td></tr>\n';
	const empty = '<tr><td></td><td></td><td></td><td>12</td></tr>\n';

	it('tells one that says the same without end', () => {
		expect(hasRunAwayOnPage(`Den ${'och de måtte, at de kunne, '.repeat(120)}`)).toBe(true);
		expect(hasRunAwayOnPage(`Den ${'som nu, '.repeat(400)}som`)).toBe(true);
	});

	it('tells it by its longer piece where that ends in a row of dots', () => {
		expect(hasRunAwayOnPage(`${'Summa enligt bilagan ..........\n'.repeat(120)}`)).toBe(true);
	});

	it('leaves a page its rows that are alike, and more of them where they are empty', () => {
		expect(hasRunAwayOnPage(row.repeat(50))).toBe(false);
		expect(hasRunAwayOnPage(row.repeat(80))).toBe(true);
		expect(hasRunAwayOnPage(empty.repeat(100))).toBe(false);
		expect(hasRunAwayOnPage(empty.repeat(200))).toBe(true);
	});

	/** So many cells, no two of which are alike. */
	const written = (count: number, row = 0) =>
		Array.from({ length: count }, (_, i) => `${7 * i + 1000 * row}`);
	/** The ways to write a table with these rows, the last of which has not ended. */
	const ways: Record<string, (...rows: string[][]) => string> = {
		LaTeX: (...rows) =>
			`\\begin{tabular}{cc} ${rows.map((cells) => cells.join(' & ')).join(' \\\\ ')}`,
		HTML: (...rows) =>
			`<table>${rows.map((cells) => `<tr><td>${cells.join('</td><td>')}`).join('</td></tr>')}`,
		'HTML with a line for each cell': (...rows) =>
			`<table>\n${rows.map((cells) => `<tr>\n<td>${cells.join('</td>\n<td>')}`).join('</td>\n</tr>\n')}`,
		OTSL: (...rows) => rows.map((cells) => `<fcel>${cells.join('<fcel>')}`).join('<nl>'),
		Markdown: (...rows) => rows.map((cells) => `| ${cells.join(' | ')} |`).join('\n'),
	};
	/** A region in the form that we ask for, as far as it is written. */
	const region = (value: object, space?: number): string =>
		JSON.stringify(
			{ regions: [{ kind: 'Text', box: [1, 2, 3, 4], ...value }] },
			null,
			space,
		).replace(/[\s\]}]+$/, '');

	it.each([
		...Object.entries(ways),
		...Object.entries(ways).map(
			([name, write]) =>
				[
					`${name}, in JSON`,
					(...rows: string[][]) =>
						JSON.stringify([{ bbox: [1, 2, 3, 4], category: 'Table', text: write(...rows) }]),
				] as const,
		),
		['the form that we ask for', (...rows: string[][]) => region({ rows })] as const,
		['that form, a line for each cell', (...rows: string[][]) => region({ rows }, 2)] as const,
	])(
		'tells one that writes a row of a table without end, though no two of its cells are alike: %s',
		(_, write) => {
			const names = ['Lucia', '3'];
			expect(hasRunAwayOnPage(write(names, written(MOST_CELLS)))).toBe(false);
			expect(hasRunAwayOnPage(write(names, written(MOST_CELLS + 2)))).toBe(true);
			// As many cells in rows that end.
			const rows = Array.from({ length: 30 }, (_, row) => written(9, row));
			expect(hasRunAwayOnPage(write(...rows))).toBe(false);
		},
	);

	it.each([undefined, 2])(
		'tells one that writes empty lines without end, as some do for a picture (space: %s)',
		(space) => {
			const empty = (count: number) => Array.from({ length: count }, () => '');
			const lines = (count: number) => region({ lines: ['Hur sover du?', ...empty(count)] }, space);
			expect(hasRunAwayOnPage(lines(MOST_CELLS))).toBe(false);
			expect(hasRunAwayOnPage(lines(MOST_CELLS + 1))).toBe(true);
			// A form that nobody filled in has as many empty cells.
			const rows = Array.from({ length: 60 }, () => empty(5));
			expect(hasRunAwayOnPage(region({ rows }, space))).toBe(false);
		},
	);

	it.each([undefined, 2])(
		'leaves a region all of its lines and rows, whatever is written in them (space: %s)',
		(space) => {
			const many = (write: (i: number) => string) =>
				Array.from({ length: 300 }, (_, i) => write(i));
			const list = ['Förteckning, [struket] 1889', ...many((i) => `${i}. Per Olsson nr ${7 * i}`)];
			expect(hasRunAwayOnPage(region({ lines: list }, space))).toBe(false);
			const bars = many((i) => `${i} | ${7 * i}`).map((cell) => ['Lars', cell]);
			expect(hasRunAwayOnPage(region({ rows: bars }, space))).toBe(false);
			// As often as in any other form: how far a line is moved in makes none longer.
			const ditto = Array.from({ length: 40 }, () => ['dito', '', '', '', '', '', '', '', '', '']);
			expect(hasRunAwayOnPage(region({ rows: ditto }, space))).toBe(false);
		},
	);

	it.each(['\n', ' ', '\n\n', '  \n'])('tells one that writes nothing but blanks: %j', (blank) => {
		// Between two regions a server that holds the model to the form lets it do that as long as it likes.
		for (const text of ['Protokoll', `${region({ lines: ['Protokoll'] })}]},`]) {
			expect(hasRunAwayOnPage(text + blank.repeat(60))).toBe(false);
			expect(hasRunAwayOnPage(text + blank.repeat(600))).toBe(true);
			expect(hasRunAwayOnPage(`${text}${blank.repeat(600)}x`)).toBe(false);
		}
	});

	it('takes no names in quotation marks for a list', () => {
		const names = Array.from({ length: 120 }, (_, i) => `"Lars ${i}","Nora ${7 * i}",`);
		expect(hasRunAwayOnPage(`Namn, [oläsligt]\n${names.join('\n')}`)).toBe(false);
	});

	it('takes the signs of a table in a text for what they are there', () => {
		const names = Array.from({ length: 300 }, (_, i) => `Item ${i} Lars`).join(' & ');
		expect(hasRunAwayOnPage(names)).toBe(false);
		expect(hasRunAwayOnPage(`${ways['LaTeX']!(['a', 'b'])} \\end{tabular} ${names}`)).toBe(false);
	});

	it.each([
		['Surya', (i: number) => `<|Text|><|183|><|${i}|><|867|><|909|><p>Stycke ${i} om Nora</p>`],
		['DeepSeek-OCR', (i: number) => `<|ref|>text<|/ref|><|det|>[[90, ${i}, 834, 192]]<|/det|>${i}`],
	])('takes the marks of a model for no bars of a table: %s', (_, block) => {
		const blocks = Array.from({ length: 60 }, (_, i) => block(i));
		expect(hasRunAwayOnPage(blocks.join(''))).toBe(false);
	});

	it('takes no text for one that goes on differently', () => {
		const lines = Array.from({ length: 200 }, (_, i) => `Item ${i}: betalt till Lars i Nora`);
		expect(hasRunAwayOnPage(lines.join('\n'))).toBe(false);
	});
});
