import { describe, expect, it } from 'vitest';
import { hasRunAway, hasRunAwayOnPage, keptOf } from './loops.ts';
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

	it.each(Object.entries(ways))(
		'tells one that writes a row of a table without end, though no two of its cells are alike: %s',
		(_, write) => {
			const names = ['Lucia', '3'];
			for (const text of [
				write,
				(...rows: string[][]) => JSON.stringify({ text: write(...rows) }),
			]) {
				expect(hasRunAwayOnPage(text(names, written(MOST_CELLS)))).toBe(false);
				expect(hasRunAwayOnPage(text(names, written(MOST_CELLS + 2)))).toBe(true);
				// As many cells in rows that end.
				const rows = Array.from({ length: 30 }, (_, row) => written(9, row));
				expect(hasRunAwayOnPage(text(...rows))).toBe(false);
			}
		},
	);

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
