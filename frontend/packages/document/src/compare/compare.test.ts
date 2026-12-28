import { describe, expect, it } from 'vitest';
import { compareTexts, inAll, measureText, type Comparison } from './compare.ts';

/** Each line with what differs in [brackets], and the other text's below it where it is not the same. */
function shown(comparison: Comparison, text: readonly string[]): string[] {
	const marked = (line: string, apart: Comparison['lines'][number]['apart']): string =>
		apart.reduceRight(
			(left, { range: [from, to] }) =>
				`${left.slice(0, from)}[${left.slice(from, to)}]${left.slice(to)}`,
			line,
		);
	return comparison.lines.flatMap(({ line, apart, other, isSame, isMoved }) => [
		...(line === null ? [] : [`${isMoved ? '~ ' : ''}${marked(text[line]!, apart)}`]),
		...(isSame ? [] : [`  > ${marked(other.text, other.apart)}`]),
	]);
}

const compare = (text: string[], other: string[]) => {
	const comparison = compareTexts(text, other);
	return { ...comparison, shown: shown(comparison, text) };
};

describe('two texts of a page', () => {
	it('are the same', () => {
		const text = ['Stockholm den 5 maj', '', 'Kära Syster'];
		const { shown, apart, lines } = compare(text, text);
		expect(shown).toEqual(text);
		expect(apart).toEqual({ letters: 0, words: 0 });
		expect(lines.every(({ isSame }) => isSame)).toBe(true);
	});

	it('differ in some words, and in some letters of them', () => {
		const text = ['Stockholm den 5 maj 1882', 'min kära Syster'];
		const { shown, apart, other, lines } = compare(text, [
			'Stokholm den 3 maj 1882',
			'min kära Syster',
		]);
		expect(shown).toEqual([
			'[Stockholm] den [5] maj 1882',
			'  > [Stokholm] den [3] maj 1882',
			'min kära Syster',
		]);
		expect(apart).toEqual({ letters: 2, words: 2 });
		expect(other).toEqual({ letters: 'Stokholm den 3 maj 1882 min kära Syster'.length, words: 8 });
		expect(lines[0]!.apart).toEqual([
			{ range: [0, 9], letters: [[3, 4]] },
			{ range: [14, 15], letters: [[14, 15]] },
		]);
		expect(lines[0]!.other.apart[0]).toEqual({ range: [0, 8], letters: [] });
	});

	it('cut their lines at other words', () => {
		const text = ['belägen å ofvanberörde ställe, så har,', 'efter det att af det tillgripne'];
		const other = ['belägen å ofvanberörde', 'ställe, så har, efter det', 'att af de tillgripne'];
		const { shown, apart } = compare(text, other);
		expect(shown).toEqual([
			'belägen å ofvanberörde ställe, så har,',
			'efter det att af [det] tillgripne',
			'  > efter det att af [de] tillgripne',
		]);
		expect(apart).toEqual({ letters: 1, words: 1 });
	});

	it('say which of the lines of the other text stand for each', () => {
		const text = ['belägen å ofvanberörde ställe, så har,', 'efter det att af det tillgripne'];
		const other = [
			'belägen å ofvanberörde',
			'ställe, så har, efter det',
			'att af de tillgripne',
			'N:o 7',
		];
		const { lines } = compareTexts(text, other);
		expect(lines.map(({ line, other }) => [line, other.lines])).toEqual([
			[0, [0, 1]],
			[1, [1, 2]],
			[null, [3]],
		]);
	});

	it('write a word as two, and two as one', () => {
		const { shown, apart } = compare(
			['det till kom ett bref ifrån dem'],
			['det tillkom ett bref i från dem'],
		);
		expect(shown).toEqual([
			'det [till] [kom] ett bref [ifrån] dem',
			'  > det [tillkom] ett bref [i] [från] dem',
		]);
		expect(apart.letters).toBe(2);
	});

	it('have a sign of their own for a word that goes on in the next line', () => {
		const { apart, lines } = compare(
			['tillgripne åter¬', 'funnits 190'],
			['tillgripne åter-', 'funnits 190'],
		);
		expect(apart).toEqual({ letters: 0, words: 0 });
		expect(lines.every(({ isSame }) => isSame)).toBe(true);
		// Not one that stands alone.
		expect(compare(['summa ¬'], ['summa -']).apart.words).toBe(1);
	});

	it('are written with other signs for the same letters', () => {
		const { apart } = compare(['Fo\u0308rsamling å'], ['Församling a\u030a']);
		expect(apart).toEqual({ letters: 0, words: 0 });
	});

	it('have lines that the other has not', () => {
		const text = ['Kära Syster', 'Tack för brefvet', 'som kom i går', 'Din Broder'];
		const other = [
			'N:o 17',
			'Kära Syster',
			'Tack för brefvet',
			'Alla äro friska här',
			'Din Broder',
		];
		const { shown, apart } = compare(text, other);
		expect(shown).toEqual([
			'  > [N:o] [17]',
			'Kära Syster',
			'Tack för brefvet',
			'[som] [kom] [i] [går]',
			'  > [Alla] [äro] [friska] [här]',
			'Din Broder',
		]);
		expect(apart.words).toBe(2 + 4);
	});

	it('are the same once each line of the other is taken over, wherever that has cut its lines', () => {
		/** The text after a person has gone from line to line and taken over what the other text has. */
		const taken = (text: readonly string[], other: readonly string[]): string[] => {
			const now = [...text];
			for (let left = 20; left > 0; left--) {
				const { lines } = compareTexts(now, other);
				const at = lines.findIndex(({ isSame }) => !isSame);
				if (at < 0) return now;
				const { line, other: its } = lines[at]!;
				if (line !== null) now[line] = its.text;
				else {
					const before = lines.slice(0, at).findLast(({ line }) => line !== null)?.line ?? -1;
					now.splice(before + 1, 0, its.text);
				}
			}
			throw new Error(`There is no end to it: ${JSON.stringify(now)}`);
		};
		const text = ['20', 'Slecht: 1,4', '7,8'];
		const other = ['20', '10', '0', '1,4', '7,8'];
		// The other has it in the middle of the line: put in after that, it would be in another place still.
		expect(compare(text, other).shown).toEqual(['20', '[Slecht:] 1,4', '  > [10] [0] 1,4', '7,8']);
		expect(taken(text, other)).toEqual(['20', '10 0 1,4', '7,8']);
		expect(
			taken(['Anno 1712 blef begrafwen Oluf'], ['Anno 1712 blef', 'den 3', 'begrafwen Oluf']),
		).toEqual(['Anno 1712 blef den 3 begrafwen Oluf']);
		// Also around a line that stands elsewhere.
		const moved = 'Hustrun Kierstin Larsdotter i Backa';
		const rest = ['af hetsig feber och brännsiuka', 'gammal 63 åhr och 4 månader'];
		expect(
			taken(
				['Anno 1712 blef begrafwen Oluf Pehrsson', ...rest, moved],
				['Anno 1712 blef', moved, '3', 'begrafwen Oluf Pehrsson', ...rest],
			),
		).toEqual(['Anno 1712 blef 3 begrafwen Oluf Pehrsson', ...rest, moved]);
	});

	it('have lines of their own between two halves of a line that is shorter than these', () => {
		const text = ['Oluf Pehrsson'];
		const other = ['Oluf', 'Anno 1712 den 3 Martij blef begrafwen', 'af hetsig feber', 'Pehrsson'];
		expect(compare(text, other).shown).toEqual([
			'Oluf Pehrsson',
			'  > [Anno] [1712] [den] [3] [Martij] [blef] [begrafwen]',
			'  > [af] [hetsig] [feber]',
		]);
	});

	it('have a line twice that the other has once', () => {
		const text = ['och hans hustru', 'och hans son', 'och hans dotter'];
		const { shown } = compare(text, ['och hans hustru', 'och hans dotter']);
		expect(shown).toEqual(['och hans hustru', '[och] [hans] [son]', '  > ', 'och hans dotter']);
		// The other way round it is a line of its own.
		expect(compare(['och hans hustru', 'och hans dotter'], text).shown).toEqual([
			'och hans hustru',
			'  > [och] [hans] [son]',
			'och hans dotter',
		]);
	});

	it('have a line in another place: that is no difference', () => {
		const lines = [
			'Protokoll hållet vid lagtima ting',
			'närvarande nämndemännen från orten',
			'sedan tinget blifvit utlyst',
		];
		const note = 'afsked beviljadt den 3 juni';
		const { shown, apart } = compare([...lines, note], [note.replace('3', '8'), ...lines]);
		expect(shown).toEqual([
			...lines,
			'~ afsked beviljadt den [3] juni',
			'  > afsked beviljadt den [8] juni',
		]);
		expect(apart).toEqual({ letters: 1, words: 1 });
	});

	it('read two columns in another order', () => {
		const left = [
			'Anders Persson bonde i Näs',
			'Olof Nilsson torpare i Berg',
			'Brita Larsdotter änka',
		];
		const right = [
			'född 1801 i Umeå socken',
			'flyttade 1833 till Skellefteå',
			'död af hetsig feber',
		];
		const { shown, apart } = compare([...left, ...right], [...right, ...left]);
		expect(shown.map((line) => line.replace('~ ', ''))).toEqual([...left, ...right]);
		expect(apart).toEqual({ letters: 0, words: 0 });
	});

	it('have nothing in common', () => {
		const { shown, apart, other } = compare(['Räkning'], ['Kära Syster och Broder']);
		expect(shown).toEqual(['[Räkning]', '  > [Kära] [Syster] [och] [Broder]']);
		expect(apart.words).toBe(4);
		expect(apart.letters).toBeLessThanOrEqual(other.letters);
	});

	it('are empty, one of them or both', () => {
		expect(compare([], [])).toMatchObject({ lines: [], apart: { letters: 0, words: 0 } });
		expect(compare(['Kära Syster'], [])).toMatchObject({
			shown: ['[Kära] [Syster]', '  > '],
			apart: { letters: 11, words: 2 },
			other: { letters: 0, words: 0 },
		});
		expect(compare([], ['Kära', 'Syster'])).toMatchObject({
			shown: ['  > [Kära]', '  > [Syster]'],
			apart: { letters: 11, words: 2 },
		});
	});
});

describe('tables', () => {
	it('keep the cells of the other text', () => {
		const { lines, shown } = compare(['Mjöl\t12\t3 50'], ['Mjöl\t17\t3 50']);
		expect(shown).toEqual(['Mjöl\t[12]\t3 50', '  > Mjöl\t[17]\t3 50']);
		expect(lines[0]!.other.text).toBe('Mjöl\t17\t3 50');
	});

	it('are not the same where the same words stand in other cells', () => {
		const { lines, apart } = compare(['Mjöl\t\t12'], ['Mjöl\t12']);
		expect(lines[0]).toMatchObject({ isSame: false, apart: [], other: { text: 'Mjöl\t12' } });
		expect(apart).toEqual({ letters: 0, words: 0 });
	});

	it('are the same as their rows written without cells', () => {
		expect(compare(['Mjöl\t12\t3 50'], ['Mjöl  12 3 50']).lines[0]!.isSame).toBe(true);
	});

	it('have the empty cells before the first word of a row and after its last', () => {
		const row = '\tAntal\tSumma\t\t';
		const { lines, shown } = compare(
			['Räkning', row, row],
			['Räkning', row, '\tAntal\tSkilling\t'],
		);
		expect(lines[1]).toMatchObject({ isSame: true, other: { text: row } });
		expect(shown.slice(2)).toEqual(['\tAntal\t[Summa]\t\t', '  > \tAntal\t[Skilling]\t']);
		// But no empty cell where the row has words that stand beside another line, nor between two rows.
		const cut = compare(['Råg\t12', 'Korn\t7'], ['Råg\t12\tKorn\t7']).lines;
		expect(cut.map(({ other }) => other.text)).toEqual(['Råg\t12', 'Korn\t7']);
		const joined = compare(['Råg\t12\tKorn\t7'], ['\tRåg\t12\t', '\tKorn\t7\t']).lines;
		expect(joined.map(({ other }) => other.text)).toEqual(['\tRåg\t12 Korn\t7\t']);
		// Without them it is another row, whose words stand in other cells.
		const moved = compare([row], ['Antal\tSumma\t\t']).lines[0]!;
		expect(moved).toMatchObject({ isSame: false, other: { text: 'Antal\tSumma\t\t' } });
	});
});

it('counts as the plain way does, however the two are cut into lines', () => {
	const plain = (a: string, b: string): number => {
		let row = Array.from({ length: b.length + 1 }, (_, j) => j);
		for (let i = 1; i <= a.length; i++) {
			const next = [i];
			for (let j = 1; j <= b.length; j++)
				next.push(
					Math.min(row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1), row[j]! + 1, next[j - 1]! + 1),
				);
			row = next;
		}
		return row[b.length]!;
	};
	let seed = 1;
	const random = (below: number): number => (seed = (seed * 48271) % 2147483647) % below;
	const word = (): string => 'abcdeåäö'.slice(random(4), 4 + random(5)).repeat(1 + random(2));
	const lines = (words: string[], length: number): string[] =>
		Array.from({ length: Math.ceil(words.length / length) }, (_, i) =>
			words.slice(i * length, (i + 1) * length).join(' '),
		);
	for (let round = 0; round < 60; round++) {
		const words = Array.from({ length: random(60) }, word).filter(Boolean);
		const others = words.flatMap(
			(it) => [[it], [it], [it], [], [word()], [it, word()]][random(6)]!,
		);
		const other = others.filter(Boolean);
		const { apart, lines: compared } = compareTexts(lines(words, 7), lines(other, 5));
		if (compared.some(({ isMoved }) => isMoved)) continue;
		expect(apart.letters).toBe(plain(words.join(' '), other.join(' ')));
		// Every word of the other text stands somewhere, once.
		const kept = compared.flatMap((line) => line.other.text.split(' ')).filter(Boolean);
		expect(kept.sort()).toEqual(other.toSorted());
	}
});

describe('how much of a text is wrong', () => {
	it('is counted in characters and in words of the right one', () => {
		const right = ['Stockholm den 5 maj', 'Kära Syster'];
		// Two letters are changed, one is missing, and one word is too many.
		const { wrong, of } = measureText(['Stockhulm den 5 mal', 'Kra Syster jag'], right);
		expect(wrong).toEqual({ letters: 3 + ' jag'.length, words: 4 });
		expect(of).toEqual({ letters: 'Stockholm den 5 maj Kära Syster'.length, words: 6 });
		expect(measureText(right, right).wrong).toEqual({ letters: 0, words: 0 });
	});

	it('is all of it where nothing was read, and as much as was read where there is nothing', () => {
		const right = ['Kära Syster'];
		expect(measureText([], right)).toMatchObject({ wrong: { letters: 11, words: 2 } });
		const blank = measureText(right, []);
		expect([blank.wrong, blank.of]).toEqual([
			{ letters: 11, words: 2 },
			{ letters: 0, words: 0 },
		]);
	});

	it('is counted with the order of the lines and without', () => {
		const right = ['Protokoll hållet vid tinget', 'den femte maj i Upsala', 'Närvarande nämndemän'];
		const [first, second, third] = right;
		const { wrong, inOrder } = measureText([third!, first!, second!], right);
		expect(wrong).toEqual({ letters: 0, words: 0 });
		expect(inOrder.words).toBe(4);
		expect(inOrder.letters).toBeGreaterThan(0);
		// Nothing stands in another place: both are the same.
		const other = measureText([first!, 'den sjette maj i Upsala', third!], right);
		expect(other.inOrder).toBe(other.wrong);
	});

	it('is counted over several pages by their length', () => {
		const [short, long] = [
			measureText(['ab'], ['ax']),
			measureText(['Kära Syster och Broder'], ['Kära Syster och Broder']),
		];
		expect(inAll([short, long])).toEqual({
			wrong: { letters: 1, words: 1 },
			inOrder: { letters: 1, words: 1 },
			of: { letters: 24, words: 5 },
		});
		expect(inAll([])).toMatchObject({ of: { letters: 0, words: 0 } });
	});
});
