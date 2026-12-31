import { beforeEach, describe, expect, it } from 'vitest';
import { isSeen, isWorkedOn } from '@ra-atr/document';
import { edits } from '#lib/library/edits.svelte.ts';
import { library } from '#lib/library/library.svelte.ts';
import { ownWords, type OwnWord } from '#lib/library/own-words.svelte.ts';
import type { ImageDocument } from '#lib/types.ts';
import { ownWordsOn } from './own-words-on.ts';

let page: ImageDocument;
const word = (from: string, to: string, isCaseKept = false): OwnWord => ({ from, to, isCaseKept });

/** The page as a model has just read it. */
function read(...lines: string[]): void {
	page.lines = lines.map((text, id) => ({
		id,
		bbox: { x: 0, y: 50 * id, w: 900, h: 40, confidence: 1 },
		text,
		confidence: 0.9,
		complete: true,
	}));
	page.groups = [
		{ id: 'group-1', name: 'text', lineIds: page.lines.map(({ id }) => id), collapsed: false },
	];
}
const all = () => new Set(page.lines.map(({ id }) => id));
const have = (...words: OwnWord[]) => edits.replaceListed(page, ownWordsOn(page, words, all()));
const texts = () => page.lines.map(({ text }) => text);

beforeEach(() => {
	library.remove('R1');
	const pages = [{ number: 1, size: { width: 1000, height: 1000 } }];
	page = library.addArchive({ id: 'R1', title: 'Volume', pages }).pages[0]!;
});

describe('the words that a person has replaced in every new text', () => {
	it('are whole words only, with the capitals of their place', () => {
		read('Johanson och Johansons son', 'JOHANSON');
		have(word('johanson', 'johansson'));
		expect(texts()).toEqual(['Johansson och Johansons son', 'JOHANSSON']);
	});

	it('are only those with the same capitals, where the person wants it so', () => {
		read('Berg vid ett berg');
		have(word('Berg', 'Bergh', true));
		expect(texts()).toEqual(['Bergh vid ett berg']);
	});

	it('are looked for in what was read, and never in what another one has put there', () => {
		read('ock oc ock');
		have(word('ock', 'oc'), word('oc', 'och'));
		expect(texts()).toEqual(['oc och oc']);
	});

	it('leave the lines alone that were not read now', () => {
		read('zing', 'zing');
		edits.replaceListed(page, ownWordsOn(page, [word('zing', 'zink')], new Set([1])));
		expect(texts()).toEqual(['zing', 'zink']);
	});

	it('are no work of the person, who has not seen the line', () => {
		read('zing');
		have(word('zing', 'zink'));
		const [line] = page.lines;
		expect(line).toMatchObject({ read: 'zing', partly: 'listed' });
		expect([isWorkedOn(line!), isSeen(line!)]).toEqual([false, false]);
		edits.check(page);
		expect(isSeen(page.lines[0]!)).toBe(true);
	});

	it('can be taken back at once, and made again', () => {
		read('zing i zing', 'annat');
		have(word('zing', 'zink'));
		edits.takeListedBack(page);
		expect(texts()).toEqual(['zing i zing', 'annat']);
		expect(page.lines[0]!.edited).toBeUndefined();
		edits.undo(page);
		expect(texts()).toEqual(['zink i zink', 'annat']);
		edits.undo(page);
		expect(texts()).toEqual(['zing i zing', 'annat']);
	});

	it('have one replacement each', () => {
		ownWords.add(word('zing', 'zink'));
		ownWords.add(word('Zing', 'Zinck'));
		expect(ownWords.list).toEqual([word('Zing', 'Zinck')]);
		ownWords.isOn = false;
		expect(ownWords.now).toEqual([]);
	});
});
