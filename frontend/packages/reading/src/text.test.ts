import { describe, expect, it } from 'vitest';
import { MOST_CELLS } from './tables.ts';
import { classOfOpen, textLines } from './text.ts';

/** What takes long because of others does so once; what is slow by itself is so every time. */
const ON_A_BUSY_COMPUTER = { retry: 2 };

const texts = (text: string, cls: string | null) => textLines(text, cls).map((line) => line.text);

describe('textLines', () => {
	const table =
		'\\begin{tabular}{cc}\nNamn & År \\\\ \\hline\nEric Jansson & 1882 \\\\\n\\end{tabular}';

	it('gives a table its rows, their cells a tab apart, and no line that only draws it', () => {
		expect(texts(table, 'Table')).toEqual(['Namn\tÅr', 'Eric Jansson\t1882']);
	});
	it('tells a table by its beginning while its class is still to come', () => {
		expect(texts('\\begin{tabular}{cc}\nNamn & År \\\\\nEric &', null)).toEqual([
			'Namn\tÅr',
			'Eric\t',
		]);
		for (const begun of ['\\', '\\beg', '\\begin{tab']) expect(texts(begun, null)).toEqual([]);
	});
	it('takes rows that stand on one line apart', () => {
		expect(
			texts('\\begin{tabular}{p{3cm}|c} a & b \\\\ c & d \\\\ \\end{tabular}', 'Table'),
		).toEqual(['a\tb', 'c\td']);
	});
	it('gives a cell its words as they stand on the page', () => {
		expect(texts('P\\&S \\#4 & 10\\,\\% & a\\textbackslash{}b \\\\', 'Table')).toEqual([
			'P&S #4\t10\\,%\ta\\b',
		]);
		expect(texts('Inköp\\linebreak{}och frakt & \\textbf{12} \\\\', 'Table')).toEqual([
			'Inköp och frakt\t12',
		]);
	});
	it('keeps the columns apart under a cell that is merged over several', () => {
		expect(texts('\\multicolumn{2}{c}{Januari} & 3 \\\\', 'Table')).toEqual(['Januari\t\t3']);
	});
	it('takes a blank that is written by its name for an empty cell', () => {
		expect(texts('a & \\ & \\  & b \\\\ \nc & d \\\\', 'Table')).toEqual(['a\t\t\tb', 'c\td']);
		expect(texts('a \\ b', 'Text')).toEqual(['a \\ b']);
	});
	it('drops a row with nothing in it, and keeps an empty cell', () => {
		expect(texts(' & & \\\\\nHafre & & 3 \\\\', 'Table')).toEqual(['Hafre\t\t3']);
	});

	it('does not show a table that is begun once more within one', () => {
		const again = '\\begin{tabular}{ccc} & 2 \\\\ c & d \\\\';
		const begun = `\\begin{tabular}{cc} a & b \\\\ \\hline ${again} \\end{tabular}`;
		expect(texts(begun, 'Table')).toEqual(['a\tb', '\t2', 'c\td']);
		// Nor where it stands by itself, as in a row of its own.
		expect(
			texts('\\begin{tabular}{cc} a & b \\\\ \\begin{tabular}{cc} \\\\ c & d', 'Table'),
		).toEqual(['a\tb', 'c\td']);
	});
	it('ends a row in which a model has run away', () => {
		const ran = `Summa & 7${' & & 1'.repeat(200)} \\\\`;
		const [row] = texts(`\\begin{tabular}{cc} ${ran} \\end{tabular}`, 'Table');
		expect(row!.split('\t')).toHaveLength(MOST_CELLS);
		expect(row).toMatch(/^Summa\t7\t\t1\t/);
	});
	it('gives a cell no more columns than a page has room for, whatever number is written', () => {
		const wide = '\\begin{tabular}{cc} \\multicolumn{99999999999}{c}{Januari} \\\\ \\end{tabular}';
		const html = '<table><tr><td colspan="99999999999">Januari</td></tr></table>';
		for (const table of [wide, html])
			expect(texts(table, 'Table')).toEqual([`Januari${'\t'.repeat(MOST_CELLS - 1)}`]);
	});
	it.each(['<tr', '<tr><td', '<td', '<fcel', '\\multicolumn{', '\\begin{tabular}{'])(
		'is not held up by a table that goes on with %j without end',
		ON_A_BUSY_COMPUTER,
		(again) => {
			const without = again.repeat(100_000 / again.length);
			const began = performance.now();
			for (const begun of ['<table>', '<table><tr>', '\\begin{tabular}{cc} a & b \\\\ '])
				texts(begun + without, 'Table');
			// It takes some hundredths of a second.
			expect(performance.now() - began).toBeLessThan(500);
		},
	);

	it('lets a row run over several lines, up to its end', () => {
		const long =
			'\\begin{tabular}{cc}\nPetter Jacobson på\nlångresa & 17 \\\\ Olof &\n12 \\\\\n\\end{tabular}';
		expect(texts(long, 'Table')).toEqual(['Petter Jacobson på långresa\t17', 'Olof\t12']);
	});
	it('takes the next row for one of its own where the end of the one before was forgotten', () => {
		const rows = ['Ström Olof & 339', 'Stadig Mag & 344 \\\\', 'Åman Lars & 751 \\\\'];
		expect(texts(rows.join('\n'), 'Table')).toEqual([
			'Ström Olof\t339',
			'Stadig Mag\t344',
			'Åman Lars\t751',
		]);
		// And every line where no row has an end.
		expect(texts('Namn & År\nOlof & 1882\nSumma', 'Table')).toEqual([
			'Namn\tÅr',
			'Olof\t1882',
			'Summa',
		]);
	});
	it('tells a table by its rows where it was not begun', () => {
		expect(texts(' & Summa & 7. \\\\\n & Remi: &', null)).toEqual(['\tSumma\t7.', '\tRemi:\t']);
		// Until a row has ended it may be a name, and in a formula the same marks keep its lines under each other.
		expect(texts('Smith & Co', null)).toEqual(['Smith & Co']);
		expect(texts('\\begin{aligned} x &= 1 \\\\', null).join()).not.toContain('\t');
	});
	it('goes on with the rows that stand behind the end of their table', () => {
		const rows = ['Namn\tÅr', 'Eric Jansson\t1882', '\t1734', 'Trinit:\t3.'];
		expect(texts(`${table}\n & 1734 \\\\\nTrinit: & 3. \\\\\n\\end{tabular}`, 'Table')).toEqual(
			rows,
		);
		// The first of them is one from its first cell on, and up to where the next table begins.
		expect(texts(`${table}\n & 17`, null)).toEqual([...rows.slice(0, 2), '\t17']);
		expect(texts(`${table}\n & 1734 \\\\\n${table}`, 'Table')).toEqual([
			...rows.slice(0, 3),
			...rows.slice(0, 2),
		]);
	});
	it('shows no mark of an end that is written twice, or names the columns again', () => {
		const rows = ['Namn\tÅr', 'Eric Jansson\t1882'];
		for (const more of ['\n\\end{tabular}', '{c|r}', '\n\\end{tabulartabular}'])
			expect(texts(`${table}${more}`, 'Table')).toEqual(rows);
		expect(texts(table.replace(' \\hline', ' \\end{tabular}'), 'Table')).toEqual(rows);
	});
	it('leaves the lines around a table as they are', () => {
		const around = `Tabell 1: P & S\n${table}\nSumma 12\n${table}`;
		expect(texts(around, 'Text')).toEqual([
			'Tabell 1: P & S',
			'Namn\tÅr',
			'Eric Jansson\t1882',
			'Summa 12',
			'Namn\tÅr',
			'Eric Jansson\t1882',
		]);
	});

	it('reads a table that is written as HTML, its merged cells at the first place they cover', () => {
		const html = [
			'Tabell 2',
			'<table border="1"><caption>Utsäde</caption>',
			'<thead><tr><th rowspan="2">By</th><th colspan="2">Januari</th></tr>',
			'<tr><th>Råg</th><th>Korn &amp; havre</th></tr></thead>',
			'<tr><td>Berga<br/>gård</td><td>3</td><td></td></tr></table>',
			'Slut',
		];
		expect(texts(html.join('\n'), 'Text')).toEqual([
			'Tabell 2',
			'Utsäde',
			'By\tJanuari\t',
			'\tRåg\tKorn & havre',
			'Berga gård\t3\t',
			'Slut',
		]);
	});
	it('reads one that is written as OTSL', () => {
		expect(
			texts(
				'<ched>By<ched>Januari<lcel><nl><ucel><fcel>Råg<fcel>x < 3<nl><fcel>Berga<ecel><fcel>3<nl>',
				'Table',
			),
		).toEqual(['By\tJanuari\t', '\tRåg\tx < 3', 'Berga\t\t3']);
	});
	it('shows none of the marks while a table is still written', () => {
		const html =
			'<table><tr><td>By</td><td>12</td></tr><tr><td>Berga &amp; Ås</td><td>3</td></tr></table>';
		const seen = Array.from(html, (_, i) => texts(html.slice(0, i + 1), null)).flat();
		expect(seen.filter((line) => /[<>]|td|tr|table/.test(line))).toEqual([]);
		expect(texts(html.slice(0, 40), null)).toEqual(['By\t12']);
	});

	it('reads one that is written as Markdown', () => {
		const written = 'Skörd\n| By | Råg |\n| --- | ---: |\n| Berga | 3 |\n| Ås | \\| |\nSumma 3';
		expect(texts(written, 'Text')).toEqual(['Skörd', 'By\tRåg', 'Berga\t3', 'Ås\t|', 'Summa 3']);
		// The last row while it is still being written.
		expect(texts('| By | Råg |\n| --- | --- |\n| Berga | 1', null)).toEqual([
			'By\tRåg',
			'Berga\t1',
		]);
	});
	it.each([
		['with a bar round every cell', '| Namn | Kr |\n| Olof | 12 |\nSumma 12 kronor'],
		['before its first row', '| Räkning |\nför året\n| Namn | Kr |'],
		['with a row of dashes', '| Namn | Kr |\n| --- | --- |\n| Olof | 12 |\nSumma 12 kronor'],
		[
			'behind the last row of one in HTML',
			'<table><tr><td>Namn</td><td>Kr</td></tr>Summa 12 kronor</table>',
		],
		[
			'between two of its rows',
			'<table><tr><td>Namn</td></tr>\nSumma <b>12</b> kronor\n<tr><td>Kr</td></tr></table>',
		],
		['behind one that was not ended', '<table><tr><td>Namn</td><td>Kr</td></tr>\nSumma 12 kronor'],
	])('keeps a line without cells that stands in a table: %s', (_, table) => {
		const lines = texts(table, 'Table');
		const beside = table.includes('Summa') ? 'Summa 12 kronor' : 'för året';
		expect(lines).toContain(beside);
		// In its place among the rows.
		const [before] = lines;
		expect(before).toMatch(/^(Namn|Räkning)/);
	});
	it('gives the words of a table inside a cell to that cell', () => {
		const inner = '<table><tr><td>12</td><td>öre</td></tr></table>';
		expect(
			texts(
				`<table><tr><td>Olof ${inner}</td><td>3</td></tr><tr><td>Per</td><td>4</td></tr></table> Slut`,
				'Table',
			),
		).toEqual(['Olof 12 öre\t3', 'Per\t4', 'Slut']);
		// One that is still being written, too.
		expect(texts('<table><tr><td>Olof <table><tr><td>12</td><td>ör', 'Table')).toEqual([
			'Olof 12 ör',
		]);
	});
	it('reads the heads of a table, its merged cells and its line ends, however they are named', () => {
		const head = '\\multirow{2}{*}{\\thead{Namn}} & \\multicolumn{2}{c}{\\thead{År \\& dag}} \\\\';
		const rows = [
			'\\mbox{} & **Född**\\linebreakbreak{}vid & _Död_ \\\\',
			'Lars\\break{}Olof & 1801\\line{}maj & \\\\',
		];
		expect(texts([head, ...rows].join('\n'), 'Table')).toEqual([
			'Namn\tÅr & dag\t',
			'\tFödd vid\tDöd',
			'Lars Olof\t1801 maj\t',
		]);
	});
	it('keeps the asterisks of a figure', () => {
		expect(texts('Pris & 0.039*** & 0.04**(0.01) & 0.05**(0.02) \\\\', 'Table')).toEqual([
			'Pris\t0.039***\t0.04**(0.01)\t0.05**(0.02)',
		]);
	});

	it('takes the marks from headings and from strong, slanted and struck words', () => {
		expect(
			texts('## Protokoll\n**N:o 4** upplästes _in extenso_ den ~~3~~ 4', 'Section-header'),
		).toEqual(['Protokoll', 'N:o 4 upplästes in extenso den 3 4']);
		expect(texts('**_Lag_ om <u>vägar</u>** m\\_m &amp; annat', 'Text')).toEqual([
			'Lag om vägar m_m & annat',
		]);
		expect(texts('**Lag om vägar\noch broar, kap. 1** och **Bilaga**', 'Text')).toEqual([
			'Lag om vägar',
			'och broar, kap. 1 och Bilaga',
		]);
	});
	it('takes a mark from strong text whose other half was forgotten', () => {
		const written = [
			'**Lag om vägar',
			'**(S) **12.30 Middag**',
			'Afton** (R)** kl. 5, ITV3**',
			'**',
			'****Slut',
		];
		expect(texts(written.join('\n'), 'Text')).toEqual([
			'Lag om vägar',
			'(S) 12.30 Middag',
			'Afton (R) kl. 5, ITV3',
			'Slut',
		]);
		const own = '** p < 0.01, * p < 0.1; 0.04** och 0.039*** (**)';
		expect(texts(own, 'Text')).toEqual([own]);
		expect(texts('0,4<sup>**</sup> och **Smith,<sup>_a_</sup>** 2', 'Text')).toEqual([
			'0,4** och Smith,a 2',
		]);
	});
	it('raises and lowers digits, and lets letters stand', () => {
		expect(
			texts(
				'år 1872<sup>1</sup>, H<sub>2</sub>O, 10<sup>−3</sup>, N<sup>o</sup> 4, 1<sup>sta</sup>',
				'Text',
			),
		).toEqual(['år 1872¹, H₂O, 10⁻³, No 4, 1sta']);
	});
	it('drops a hyphen that would show only at a line end, and shows it there', () => {
		expect(texts('räken\u00adskap för bok\u00ad\nföring', 'Text')).toEqual([
			'räkenskap för bok-',
			'föring',
		]);
	});
	it('leaves a formula as it is written', () => {
		const formula = 'Då är \\(a_1 * b_2 = \\frac{c}{d}\\) och \\[x^{*}_{*}\\]';
		expect(texts(formula, 'Text')).toEqual([formula]);
	});
	it('gives a chart the names on it and its values', () => {
		const chart = [
			'<chart type="bar">',
			'title: Utsäde',
			'axis[y]: Tunnor',
			'legend[color]: items=Råg ; Korn',
			'bind: Tunnor ;  ; y',
			'',
			'| By | Råg |',
			'| --- | --- |',
			'| Berga | 1,4 |',
			'</chart>',
		].join('\n');
		expect(texts(chart, 'Chart')).toEqual([
			'Utsäde',
			'Tunnor',
			'Råg ; Korn',
			'By\tRåg',
			'Berga\t1,4',
		]);
	});
	it('says where each character stands in what was written', () => {
		const written =
			'**Kära** Syster<sup>2</sup>\n\\begin{tabular}{cc}\n\\thead{Namn} & 1 \\\\\n\\end{tabular}';
		const [first, row] = textLines(written, 'Text');
		expect(first!.text).toBe('Kära Syster²');
		expect(first!.at.map((i) => written[i]).join('')).toBe('Kära Syster2');
		expect(row!.text).toBe('Namn\t1');
		expect(row!.at.map((i) => written[i] ?? '|').join('')).toBe('Namn|1');
	});
	it('shows no mark while the text is still written', () => {
		const written = '**Lag om vägar** av _år_ 1734<sup>1</sup> och **_annat_ mer**';
		const seen = Array.from(written, (_, i) => texts(written.slice(0, i + 1), null)).flat();
		expect(seen.filter((line) => /[*<>_]|sup/.test(line))).toEqual([]);
		// And the text is there as soon as it is written.
		expect(texts(written.slice(0, 22), null)).toEqual(['Lag om vägar av å']);
	});
	it('leaves what a clerk may have written', () => {
		const written = [
			'#4 Jan Jansson * 1801 † 1862',
			'Falk Carl angde _ st. 90.',
			'P & S, 5 %',
			'jan_erik_s@post.se',
		];
		expect(texts(written.join('\n'), 'Text')).toEqual(written);
	});
});

it('takes a block that is not closed for a table once it has cells', () => {
	const classOf = (text: string) => classOfOpen(textLines(text, null).map((line) => line.text));
	expect(classOf('\\begin{tabular}{cc}\nett & två\\\\\ntre')).toBe('Table');
	expect(classOf('\\begin{tabular}{cc}')).toBe('Text');
	expect(classOf('Kära Syster\noch')).toBe('Text');
});
