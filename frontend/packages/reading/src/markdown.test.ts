import { describe, expect, it } from 'vitest';
import { splitBlocks } from './answer.ts';
import { inOurMarks } from './markdown.ts';

/** The lines that a text has on the page. */
const lines = (text: string) =>
	splitBlocks(text, { finish: 'stop' }).flatMap((block) => block.lines);
const line = (text: string) => lines(text).join(' / ');
/** What of a text shows while it is written. */
const soFar = (text: string) =>
	splitBlocks(text)
		.flatMap((block) => block.lines)
		.join(' / ');

describe('letters that are raised or lowered', () => {
	it.each([
		['Salman $^{1,2\\#}$ , Shruti', 'Salman¹,²#, Shruti'],
		['Salman ${}^{1,2 \\#}$, Shruti', 'Salman¹,²#, Shruti'],
		['Salman ${ }^{1}$', 'Salman¹'],
		['Salman \\( ^{1,3} \\) , Cletus', 'Salman¹,³, Cletus'],
		['Salman $ ^{1} $ och Ek', 'Salman¹ och Ek'],
		['$^8$ Each regression', '⁸ Each regression'],
		['October 24$^{\\text{th}}$, 2013', 'October 24th, 2013'],
		['October $24^{\\text {th }}$, 2013', 'October 24th, 2013'],
		['H$_2$O', 'H₂O'],
		['Salman<sup>1,2</sup>, Shruti', 'Salman¹,², Shruti'],
	])('%s', (written, shown) => {
		expect(line(written)).toBe(shown);
	});
});

describe('a formula in a line', () => {
	it.each([
		['steg med $37.1\\%$ om året', 'steg med 37.1% om året'],
		['om $10 \\mathrm{~mm} / \\mathrm{Hg}$ till', 'om 10 mm / Hg till'],
		['the $\\chi^2$-test', 'the χ²-test'],
		['the \\( \\chi^{2} \\) test', 'the χ² test'],
		['$\\alpha \\leq 0.05$', 'α ≤ 0.05'],
		['<math>\\frac{1}{2}</math> lod', '½ lod'],
		['7<math>\\frac{1}{2}</math> lod', '7½ lod'],
		['7<math>\\frac{3}{16}</math> lod', '7 3/16 lod'],
		['$7\\frac{3}{16}$ lod', '7 3/16 lod'],
		['(<math>\\frac{3}{16}</math> lod)', '(3/16 lod)'],
		['$(\\frac{3}{16})$ lod', '(3/16) lod'],
		['om \\( 5 \\) lod', 'om 5 lod'],
	])('is read as what stands on the page where it says no more: %s', (written, shown) => {
		expect(line(written)).toBe(shown);
	});

	it.each(['$\\sqrt{x}$ är', '\\(\\sum_{i} x_i\\) är', '$x \\to y$ är'])(
		'stays as it is written where it does: %s',
		(written) => {
			expect(line(written)).toBe(written);
		},
	);

	it.each(['Det kostar $5 eller $10.', '$ 12.50', 'US$ 3 / US$ 4'])(
		'is no amount of money: %s',
		(written) => {
			expect(line(written)).toBe(written);
		},
	);
});

describe('emphasis', () => {
	it.each([
		['*Term* är **lång**', 'Term är lång'],
		['*Competing Interests: inga.*', 'Competing Interests: inga.'],
		['***båda***', 'båda'],
		['_en_ och __två__', 'en och __två__'],
		['*en **två** tre*', 'en två tre'],
		// On the page: signs of a note, and how sure a figure is.
		['*** p<0.01, ** p<0.05, * p<0.10', '*** p<0.01, ** p<0.05, * p<0.10'],
		['0.039*** (3.78)', '0.039*** (3.78)'],
		['South India*', 'South India*'],
		['South India\\*', 'South India*'],
		['3 * 4 * 5', '3 * 4 * 5'],
	])('is no part of the text, but signs are: %s', (written, shown) => {
		expect(line(written)).toBe(shown);
	});

	it('does not reach from one cell to another', () => {
		const row = '| *** p | 0.04*** | *x* | 2* |';
		expect(line(row)).toBe('*** p\t0.04***\tx\t2*');
		const array =
			'$$\\begin{array}{ll}\n\\text{Term} & 0.03^{***} & 0.04^{***} \\\\\n\\end{array}$$';
		expect(line(array)).toBe('Term\t0.03***\t0.04***');
	});
});

describe('what only a page of HTML or Markdown has', () => {
	it.each([
		['&lt;0.05 &amp; mer', '<0.05 & mer'],
		['p&amp;lt;0.01', 'p<0.01'],
		['a<!-- dolt -->b', 'ab'],
		['<a href="https://x.se">Riksarkivet</a>', 'Riksarkivet'],
		['[Riksarkivet](https://x.se) svarar', 'Riksarkivet svarar'],
		['se [1](3) och [2] (4)', 'se [1](3) och [2] (4)'],
		['ett ![image](image_1.png) två', 'ett två'],
		['ett<input type="checkbox"/> två', 'ett två'],
		['1\\. Ett', '1. Ett'],
		['Hej<|im_end|>', 'Hej'],
		['Hej<｜end▁of▁sentence｜>', 'Hej'],
		['Hej.$$', 'Hej.'],
	])('is left out: %s', (written, shown) => {
		expect(line(written)).toBe(shown);
	});

	it('is left out where it only divides the text', () => {
		expect(lines('Ett\n\n---\n\nTvå\n===\n* * *\nTre')).toEqual(['Ett', 'Två', 'Tre']);
	});

	it('begins a new line where a part of the page does', () => {
		expect(lines('<h1>Ett</h1><p>två<br/>tre</p><div>fyra</div>')).toEqual([
			'Ett',
			'två',
			'tre',
			'fyra',
		]);
		expect(lines('ett  \ntvå\\\ntre')).toEqual(['ett', 'två', 'tre']);
	});

	it('keeps a character that a server has spoilt', () => {
		expect(line('sk\ufffdlpund')).toBe('sk\ufffdlpund');
	});
});

describe('a list of HTML', () => {
	it('has its numbers and its dashes', () => {
		expect(lines('<ul><li>ett</li><li>två</li></ul>')).toEqual(['- ett', '- två']);
		expect(lines('<ol start="9"><li>nio</li><li>tio</li><li>elva</li></ol>')).toEqual([
			'9. nio',
			'10. tio',
			'11. elva',
		]);
		expect(lines('<ol><li>ett<ul><li>inne</li><li>i</li></ul></li><li>två</li></ol>')).toEqual([
			'1. ett',
			'- inne',
			'- i',
			'2. två',
		]);
	});

	it('has them without the ends of its items, and without its own', () => {
		expect(lines('<ol><li>ett<li>två</ol>')).toEqual(['1. ett', '2. två']);
		expect(lines('<li>ett</li><li>två</li>')).toEqual(['- ett', '- två']);
	});

	it('has no second number where the model wrote one', () => {
		expect(lines('<ol><li>1) ett</li><li>2) två</li></ol>')).toEqual(['1) ett', '2) två']);
		expect(lines('<ul><li>- ett</li><li>- två</li></ul>')).toEqual(['- ett', '- två']);
	});
});

describe('a text that is still being written', () => {
	it.each([
		['Hej <su', 'Hej'],
		['Hej <', 'Hej'],
		['Hej </di', 'Hej'],
		['Hej &am', 'Hej'],
		['Hej ![ima', 'Hej'],
		['Hej ![image](im', 'Hej'],
		['Hej $', 'Hej'],
		['Hej $^{1', 'Hej'],
		['Hej \\( ^{', 'Hej'],
		['Hej\n\n##', 'Hej'],
		['Hej\n\n``', 'Hej'],
		['Hej *du', 'Hej du'],
		['Hej **du gla', 'Hej du gla'],
		['Hej <|im_', 'Hej'],
		// These are no beginnings of marks.
		['Det kostar $5', 'Det kostar $5'],
		['Ek & son', 'Ek & son'],
	])('does not show the beginning of a mark: %s', (written, shown) => {
		expect(soFar(written)).toBe(shown);
	});

	it.each(['Hej <b', 'Ek &', 'Hej ![bild', 'Det kostar 5 $'])(
		'keeps what looks like one at its end once it is done: %s',
		(written) => {
			expect(line(written)).toBe(written);
		},
	);
});

it('says where every character of a text comes from', () => {
	const text = '<p>Salman $^{\\text{a}}$ , *Ek* &amp;lt; $37.1\\%$</p>';
	const { text: bare, placeOf } = inOurMarks(text, false);
	for (const [i, c] of [...bare].entries())
		if (/[\w%,]/.test(c)) expect(text[placeOf(i)], `${c} at ${i}`).toBe(c);
});
