// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest';
import { contentOf, type Content } from '#lib/library/content.ts';
import { edits } from '#lib/library/edits.svelte.ts';
import { library } from '#lib/library/library.svelte.ts';
import { versionOf } from '#lib/library/versions.ts';
import type { ImageDocument, Line, LineGroup } from '#lib/types.ts';
import { ComparedPage, cutNear, type ComparedRow, type Cut } from './compared-page.svelte.ts';
import { comparing } from './comparing.svelte.ts';

/** A line whose words stand side by side; the height of the page that it takes is its own. */
function line(id: number, text: string): Line {
	const y = 100 * id;
	const words = text
		.split(/\s+/)
		.map((word, i) => ({ text: word, bbox: { x: 100 * i, y, w: 90, h: 40 } }));
	return {
		id,
		text,
		bbox: { x: 0, y, w: 100 * words.length, h: 40, confidence: 1 },
		confidence: 0.9,
		complete: true,
		words,
		placed: true,
	};
}
/** Blocks with lines that say this, one after the other down the page. */
function content(...blocks: string[][]): Pick<Content, 'groups' | 'lines' | 'lineCounter'> {
	let id = 0;
	const lines: Line[] = [];
	const groups = blocks.map((texts, i): LineGroup => {
		const own = texts.map((text) => line(id++, text));
		lines.push(...own);
		const rect = { x: 0, y: own[0].bbox.y, w: 1000, h: 100 * own.length };
		const lineIds = own.map(({ id }) => id);
		return { id: `block-${i + 1}`, name: 'Text', lineIds, collapsed: false, rect };
	});
	return { groups, lines, lineCounter: id };
}

let page: ImageDocument;
let held: number | null;
let compared: ComparedPage;

/** Have the page say the one, and another one of its texts the other. */
function compare(own: Partial<Content>, other: Partial<Content>): void {
	Object.assign(page, own);
	const text = { ...contentOf(page), ...other };
	compared = new ComparedPage(page, versionOf(text, 'v-1'), text, (line) => line === held);
}
/** Two others of its texts, which the person cannot change here. */
function compareOthers(own: Content, other: Content): void {
	compared = new ComparedPage(page, versionOf(other, 'v-1'), other, () => false, own);
}
const LETTER = ['Kära moder', 'jag mår väl', 'och hoppas', 'detsamma', 'af eder', 'Eder son'];
const written = (text: string) => compared.of(page.lines.find((line) => line.text === text)!.id)!;

const inWords = (row: ComparedRow): string => {
	if (row.kind === 'fold') return `… ${row.pairs.length}`;
	if (row.kind === 'block') return `# ${row.number}`;
	const { line, other, isSame } = row.pair;
	return `${line?.text ?? '-'} ${isSame ? '=' : '|'} ${other.text || '-'}`;
};
const rows = () => compared.rows.map(inWords);

beforeEach(() => {
	library.remove('R1');
	const size = { width: 1000, height: 2000 };
	[page] = library.addArchive({ id: 'R1', title: 'Volume', pages: [{ number: 1, size }] }).pages;
	comparing.isWhole = false;
	held = null;
});

describe('the lines of a page and those of another text of it', () => {
	it('are beside each other where they differ, and folded away where several are the same', () => {
		compare(content(LETTER), content(LETTER.with(1, 'jag mår wäl').with(5, 'Eder dotter')));
		expect(rows()).toEqual([
			// One line that is the same takes no more room than to say so.
			'Kära moder = Kära moder',
			'jag mår väl | jag mår wäl',
			'… 3',
			'Eder son | Eder dotter',
		]);
		expect([compared.count, compared.total]).toEqual([2, 6]);
	});

	it('are all there when the person asks for them, or for some of them', () => {
		compare(content(LETTER), content(LETTER.with(5, 'Eder dotter')));
		const [fold] = compared.rows;
		if (fold.kind === 'fold') compared.unfold(fold.pairs);
		expect(rows()).toHaveLength(6);
		compared.showWhole(true);
		expect(rows()).toHaveLength(6);
		// And away again, those that were folded out one by one too.
		compared.showWhole(false);
		expect(rows()).toEqual(['… 5', 'Eder son | Eder dotter']);
	});

	it('have the page’s blocks named between them where all are shown, and it has several', () => {
		compare(content(LETTER.slice(0, 2), LETTER.slice(2)), content(LETTER));
		expect(rows()).toEqual(['… 6']);
		compared.showWhole(true);
		expect(rows().slice(0, 5)).toEqual([
			'# 1',
			'Kära moder = Kära moder',
			'jag mår väl = jag mår väl',
			'# 2',
			'och hoppas = och hoppas',
		]);
		compare(content(LETTER), content(LETTER));
		expect(rows()[0]).toBe('Kära moder = Kära moder');
	});

	it('are gone through in the page’s order, those that are shown', () => {
		compare(
			content(LETTER.slice(0, 2), LETTER.slice(2)),
			content(['Anno 1750', ...LETTER.with(5, 'Eder dotter')]),
		);
		expect(rows()).toEqual(['- | Anno 1750', '… 5', 'Eder son | Eder dotter']);
		expect(compared.order).toEqual([{ group: 'block-2', line: 5 }]);
	});

	it('may stand in another order there, which is no difference', () => {
		const moved = ['Eder son i Stockholm', ...LETTER.slice(0, 5)];
		compare(content([...LETTER.slice(0, 5), 'Eder son i Stockholm']), content(moved));
		expect([compared.count, compared.isMoved]).toEqual([0, true]);
		compare(content(LETTER), content(LETTER));
		expect([compared.count, compared.isMoved]).toEqual([0, false]);
	});
});

describe('a line that is the same by now', () => {
	it('stays where it is, and says that the person has seen to it', () => {
		compare(content(LETTER), content(LETTER.with(1, 'jag mår wäl')));
		expect(compared.isSettled(written('jag mår väl'))).toBe(false);
		page.lines[1].text = 'jag mår wäl';
		expect(rows()).toEqual(['Kära moder = Kära moder', 'jag mår wäl = jag mår wäl', '… 4']);
		expect(compared.count).toBe(0);
		expect(compared.isSettled(written('jag mår wäl'))).toBe(true);
		expect(compared.isSettled(written('Kära moder'))).toBe(false);
	});

	it('is shown again once the person writes something else there', () => {
		compare(content(LETTER), content(LETTER));
		page.lines[3].text = 'det samma';
		expect(rows()).toEqual(['… 3', 'det samma | detsamma', '… 2']);
	});

	it('stays too while it is what the person has before them, though it was no other before', () => {
		compare(content(LETTER), content(LETTER));
		held = 3;
		compare(content(LETTER), content(LETTER));
		expect(rows()).toEqual(['… 3', 'detsamma = detsamma', '… 2']);
		expect(compared.isSettled(written('detsamma'))).toBe(false);
	});
});

describe('what a person has written in the two texts', () => {
	it('is counted for each of them, and not what they only found right', () => {
		const corrected = content(LETTER);
		corrected.lines[0].edited = corrected.lines[2].edited = true;
		corrected.lines[3].checked = true;
		compare(content(LETTER), corrected);
		expect(compared.corrected).toEqual({ own: 0, other: 2 });
		page.lines[1].edited = true;
		expect(compared.corrected).toEqual({ own: 1, other: 2 });
	});

	it('is known of a line of the other text, also where that has one of the page’s in two', () => {
		const other = content(LETTER.toSpliced(1, 1, 'jag mår', 'väl'));
		other.lines[2].edited = true;
		compare(content(LETTER), other);
		expect(written('jag mår väl')).toMatchObject({ isSame: true });
		expect(written('jag mår väl').written?.text).toBe('väl');
		expect(written('detsamma').written).toBeUndefined();
	});

	it('is known of a line that only the other text has', () => {
		const other = content(LETTER.toSpliced(2, 0, 'Gud ske lof'));
		other.lines[2].edited = true;
		compare(content(LETTER), other);
		expect(compared.pair('other-2')).toMatchObject({ line: null, written: other.lines[2] });
	});
});

describe('the next line that differs', () => {
	const step = (from: string | null, by: 1 | -1) => compared.next(from, by)?.id;

	beforeEach(() => {
		const other = ['Anno 1750', ...LETTER.with(1, 'jag mår wäl').with(5, 'Eder dotter')];
		compare(content(LETTER), content(other));
	});

	it('is one that only the other text has, too, and after the last one comes the first', () => {
		expect(step(null, 1)).toBe('other-0');
		expect(step('other-0', 1)).toBe('line-1');
		expect(step('line-1', 1)).toBe('line-5');
		expect(step('line-5', 1)).toBe('other-0');
		expect(step('other-0', -1)).toBe('line-5');
		expect(step('line-5', -1)).toBe('line-1');
		expect(step(null, -1)).toBe('line-5');
	});

	it('is the one that comes after a line that is the same', () => {
		expect([step('line-3', 1), step('line-3', -1)]).toEqual(['line-5', 'line-1']);
	});

	it('is none where nothing differs', () => {
		compare(content(LETTER), content(LETTER));
		expect(step(null, 1)).toBeUndefined();
	});
});

describe('on the page', () => {
	it('the words are marked that the other text has otherwise', () => {
		compare(content(LETTER), content(LETTER.with(1, 'jag mår wäl')));
		expect(compared.finds).toEqual([{ group: 'block-1', line: 1, range: [8, 11], words: [2] }]);
	});

	it('every line has its place, and those words in it theirs', () => {
		compare(content(LETTER), content(LETTER.with(1, 'jag mår wäl')));
		expect(compared.cuts).toHaveLength(6);
		expect(compared.cuts[1]).toMatchObject({
			place: { x: 0, y: 100, w: 300, h: 40 },
			words: [{ x: 200, y: 100, w: 90, h: 40 }],
		});
		expect(compared.cuts[0].words).toEqual([]);
		expect(compared.widest).toBe(300);
		// The widest line of all is the same in both.
		compare(content(LETTER), content(LETTER.with(2, 'och hopas')));
		expect(compared.widest).toBe(200);
	});

	it('a word has no place where the page does not say one', () => {
		const own = content(LETTER);
		const wordsOf = (line: number) => compared.cuts[line].words;
		const [first, second, third] = own.lines[1].words!;
		own.lines[1].words = [first, second, { ...third, bbox: { ...third.bbox, w: 0 } }];
		own.lines[2].placed = false;
		compare(own, content(LETTER.with(1, 'jag må wäl').with(2, 'och hopas')));
		expect([wordsOf(1), wordsOf(2)]).toEqual([[{ x: 100, y: 100, w: 90, h: 40 }], []]);
	});

	it('a line that only the other text has stands where that says', () => {
		const other = content(['Anno 1750', ...LETTER]);
		compare(content(LETTER), other);
		const [{ place, pair }] = compared.cuts;
		expect([place, pair.id]).toEqual([{ x: 0, y: 0, w: 200, h: 40, confidence: 1 }, 'other-0']);
	});

	it('a line has no place where only that of its block is known', () => {
		const [own, other] = [content(LETTER), content(['Anno 1750', ...LETTER])];
		for (const text of [own, other]) {
			text.groups[0].reader = true;
			for (const line of text.lines) line.words = undefined;
		}
		compare(own, other);
		expect(compared.cuts).toEqual([]);
		expect([compared.widest, compared.pair('other-0')?.extra?.place]).toEqual([0, null]);
	});
});

describe('a line that only the other text has', () => {
	const add = (id = 'other-0') => {
		const own = compared.asOwn(compared.pair(id)!)!;
		return { own, at: edits.addLine(page, own.after, own.line) };
	};

	it('comes to stand after the line before it, and is one that the person has seen to', () => {
		compare(content(LETTER), content(LETTER.toSpliced(2, 0, 'och eder syster')));
		expect(rows()).toEqual(['… 2', '- | och eder syster', '… 4']);
		expect(add('other-2').at).toEqual({ group: 'block-1', line: 6 });
		expect(page.groups[0].lineIds).toEqual([0, 1, 6, 2, 3, 4, 5]);
		expect(page.lines.at(-1)).toMatchObject({
			text: 'och eder syster',
			edited: true,
			bbox: { x: 0, y: 200, w: 300, h: 40 },
			words: [{ text: 'och' }, { text: 'eder' }, { text: 'syster' }],
			placed: true,
		});
		expect(rows()).toEqual(['… 2', 'och eder syster = och eder syster', '… 4']);
		expect(compared.isSettled(written('och eder syster'))).toBe(true);
		edits.undo(page);
		expect(rows()).toEqual(['… 2', '- | och eder syster', '… 4']);
	});

	it('comes first where none is before it', () => {
		compare(content(LETTER), content(['Anno 1750', ...LETTER]));
		expect(add().own.after).toEqual({ group: 'block-1', line: null });
		expect(page.groups[0].lineIds).toEqual([6, 0, 1, 2, 3, 4, 5]);
	});

	it('goes into the next block where it stands in that', () => {
		const own = content(LETTER.slice(0, 2), LETTER.slice(2));
		const other = content(LETTER.toSpliced(2, 0, 'och eder syster'));
		compare(own, other);
		// It says that it is where the second block begins.
		expect(add('other-2').own.after).toEqual({ group: 'block-2', line: null });
		edits.undo(page);
		// Where it stands in neither, it goes on with what is before it.
		other.lines[2].bbox.y = 1500;
		compare(own, other);
		expect(add('other-2').own.after).toEqual({ group: 'block-1', line: 1 });
	});

	it('stands about beside its neighbour where the other text does not say where', () => {
		const other = content(['Anno 1750', ...LETTER, 'P.S. skrif snart']);
		other.groups[0].reader = true;
		for (const line of other.lines) line.words = undefined;
		const own = content(LETTER);
		own.lines[0].bbox.y = 30;
		own.lines[5].bbox.y = 1950;
		compare(own, other);
		const placeOf = (id: string) => compared.asOwn(compared.pair(id)!)!.line.bbox;
		// On the page still, and not outside of it. Nobody has found it there: its words are looked for.
		expect(placeOf('other-0')).toEqual({ x: 0, y: 0, w: 200, h: 40, confidence: 0 });
		expect(placeOf('other-7')).toEqual({ x: 0, y: 1960, w: 200, h: 40, confidence: 0 });
	});

	it('has the box of its block where the page knows no more of the lines there', () => {
		const own = content(LETTER);
		own.groups[0].reader = true;
		const box = { x: 5, y: 6, w: 700, h: 800, confidence: 0 };
		for (const line of own.lines) line.bbox = box;
		compare(own, content(['Anno 1750', ...LETTER]));
		expect(add().own.line.bbox).toEqual(box);
	});

	it('cannot be put on a page that has no line', () => {
		compare({ groups: [], lines: [] }, content(LETTER));
		expect(compared.asOwn(compared.pair('other-0')!)).toBeNull();
	});
});

it('how much of the other text the page has otherwise', () => {
	compare(content(['Kära Svster', 'jag mår']), content(['Kära Syster', 'jag mår']));
	expect(compared.share).toEqual({ letters: 1 / 'Kära Syster jag mår'.length, words: 1 / 4 });
	compare(content(['Kära']), { groups: [], lines: [] });
	expect(compared.share).toEqual({ letters: 4, words: 1 });
});

describe('the cut that is pointed at', () => {
	const cut = (y: number, isSame: boolean) =>
		({ place: { x: 100, y, w: 500, h: 40 }, pair: { isSame }, words: [] }) as unknown as Cut;
	const [same, apart] = [cut(100, true), cut(180, false)];
	const at = (x: number, y: number, zoom = 1) => cutNear([same, apart], { x, y }, zoom);

	it('is the one that is there', () => {
		expect([at(300, 120), at(590, 120), at(300, 200)]).toEqual([same, same, apart]);
	});

	it('is one that is near it, a difference before others', () => {
		expect(at(90, 90)).toBe(same);
		// Ten pixels from the line that is the same, thirty from the one that differs.
		expect(at(300, 150)).toBe(same);
		// Seventeen and twenty-three.
		expect(at(300, 157)).toBe(apart);
	});

	it('is none where it is far from all, as many pixels on the screen', () => {
		expect(at(300, 60)).toBeUndefined();
		expect(at(300, 60, 0.2)).toBe(same);
		expect(at(700, 200)).toBeUndefined();
	});
});

describe('two texts of which none is on the page', () => {
	it('stand beside each other with places on the page, and nothing in them can be changed', () => {
		const texts = [['Kära moder', 'jag mår väl'], ['Kära broder']];
		const [own, other] = texts.map((lines) => ({ ...contentOf(page), ...content(lines) }));
		compareOthers(own, other);
		expect(compared.isOwn).toBe(false);
		const pairs = compared.rows.flatMap((row) => (row.kind === 'pair' ? row.pair : []));
		expect(pairs.map(({ own, other }) => [own?.text ?? null, other.text])).toEqual([
			['Kära moder', 'Kära broder'],
			['jag mår väl', ''],
		]);
		expect(pairs.map(({ line, number }) => [line, number])).toEqual([
			[null, 1],
			[null, 2],
		]);
		expect(new Set(pairs.map(({ id }) => id)).size).toBe(2);
		expect(pairs.every(({ extra }) => extra)).toBe(true);
	});
});
