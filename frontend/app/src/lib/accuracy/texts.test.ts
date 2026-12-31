// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setLocale } from '#lib/i18n.svelte.ts';
import { library, type Volume } from '#lib/library/library.svelte.ts';
import { FROM_FILES, originOf } from '#lib/library/versions.ts';
import type { ImageDocument } from '#lib/types.ts';
import { add, say } from './fixtures.ts';
import {
	besideEachOther,
	CHECKED,
	isTruth,
	nameOf,
	namesOf,
	readingOf,
	countOf,
	readingsOn,
	textsIn,
	yardsticksIn,
	type Source,
} from './texts.ts';

const [LION, HTR] = ['Swedish Lion 2024', 'Swemotron-HTR'];

let volume: Volume;
beforeEach(() => {
	setLocale('en');
	library.remove('R1');
	const size = { width: 1000, height: 1000 };
	const pages = [1, 2, 3, 4].map((number) => ({ number, size }));
	volume = library.addArchive({ id: 'R1', title: 'Volume', pages });
	// Two texts of one page need two moments: their names are made of them.
	let now = 1;
	vi.spyOn(Date, 'now').mockImplementation(() => now++);
});

const yardsticks = () => yardsticksIn(textsIn(volume)).map(({ source, pages }) => [source, pages]);
/** What is measured against it, and on how many pages. */
const readings = (against: Source) =>
	countOf(textsIn(volume).map((page) => readingsOn(page, against))).map(({ source, pages }) => [
		source,
		pages,
	]);

describe('ground truth', () => {
	it('is what was brought along or checked; else two models only show how far they are apart', () => {
		for (const page of volume.pages) say(page, { model: HTR, lines: ['a'] });
		expect(yardsticks()).toEqual([]);
		add(volume.pages[0], { model: LION, lines: ['b'] });
		expect(yardsticks()).toEqual([
			[LION, 1],
			[HTR, 1],
		]);
		volume.pages[1].lines[0].checked = true;
		volume.pages[2].lines[0].edited = true;
		add(volume.pages[3], { file: '4.xml', lines: ['c'] });
		expect(yardsticks()).toEqual([
			[FROM_FILES, 1],
			[CHECKED, 2],
			[LION, 1],
			[HTR, 1],
		]);
		expect(yardsticks().map(([source]) => isTruth(source as Source))).toEqual([
			true,
			true,
			false,
			false,
		]);
	});

	it('is not what came with a PDF, which some program has read: that is measured like a model', () => {
		const [page] = volume.pages;
		say(page, { file: 'brev.pdf', inPdf: true, lines: ['a'] });
		add(page, { model: HTR, lines: ['b'] });
		expect(yardsticks().map(([source]) => isTruth(source as Source))).toEqual([false, false]);
		add(page, { file: '1.xml', lines: ['c'] });
		expect(readings(FROM_FILES).map(([source]) => nameOf(source as Source))).toEqual([
			HTR,
			'The PDF’s own text',
		]);
	});

	it('is a page of which a person has seen every line, and not some of them', () => {
		const [page] = volume.pages;
		say(page, { model: HTR, lines: [{ text: 'a', checked: true }, 'b'] });
		expect(yardsticks()).toEqual([]);
		page.lines[1].edited = true;
		expect(yardsticks()).toEqual([[CHECKED, 1]]);
		// The model is measured against what they made of its own text.
		expect(readings(CHECKED)).toEqual([[HTR, 1]]);
	});

	it('is no page without a line that they could have seen', () => {
		const [page] = volume.pages;
		say(page, { model: HTR, lines: [] });
		add(page, { model: LION, lines: ['a'] });
		expect(yardsticks().map(([source]) => source)).not.toContain(CHECKED);
	});

	it('is not what a person has gone through in a text from a file: that is one already', () => {
		const [page] = volume.pages;
		say(page, { file: '1.xml', lines: [{ text: 'a', checked: true }] });
		add(page, { model: HTR, lines: ['b'] });
		expect(yardsticks()).toEqual([[FROM_FILES, 1]]);
		expect(readings(FROM_FILES)).toEqual([[HTR, 1]]);
	});

	it('is the text that the person has put on the page, or else the last one', () => {
		const [first, second] = volume.pages;
		add(first, { file: 'old.xml', lines: ['b'] });
		say(first, { model: HTR, lines: ['a'] });
		const last = add(first, { file: 'new.xml', lines: ['c'] });
		say(second, { file: 'old.xml', lines: ['b'] });
		add(second, { file: 'new.xml', lines: ['c'] });
		const [one, two] = textsIn(volume);
		expect(one.texts.get(FROM_FILES)?.id).toBe(last.id);
		expect(two.texts.get(FROM_FILES)).toBeNull();
	});
});

describe('the readings', () => {
	it('are those of other models, first the one that has read the most', () => {
		for (const page of volume.pages) say(page, { model: HTR, lines: ['a'] });
		add(volume.pages[0], { model: 'Tridis', lines: ['b'] });
		for (const page of volume.pages.slice(0, 3)) add(page, { model: LION, lines: ['c'] });
		expect(readings(HTR)).toEqual([
			[LION, 3],
			['Tridis', 1],
		]);
		expect(readings(LION)).toEqual([
			[HTR, 3],
			['Tridis', 1],
		]);
	});

	it('are of one model where a server has it by another name', () => {
		const [first, second] = volume.pages;
		say(first, { model: HTR, lines: ['a'] });
		say(second, { model: 'swemotron-htr', lines: ['a'] });
		for (const page of [first, second]) add(page, { file: 'a.xml', lines: ['b'] });
		expect(readings(FROM_FILES)).toEqual([[HTR, 2]]);
	});

	it('are each of the times that a model has read a page, the last of them first', () => {
		const [first, second] = volume.pages;
		for (const page of [first, second]) {
			add(page, { file: 'a.xml', lines: ['right'] });
			add(page, { model: HTR, lines: ['old'] });
			say(page, { model: HTR, lines: ['new'] });
		}
		// Of this page the person has put the former text in its place again.
		const later = add(first, { model: HTR, lines: ['newest'] });
		const [[, two], [before, one], [twice]] = readings(FROM_FILES) as [Source, number][];
		expect([two, one, readings(FROM_FILES).length]).toEqual([2, 2, 3]);
		expect([HTR, before, twice].map((source) => nameOf(source))).toEqual([
			HTR,
			`${HTR} (earlier reading)`,
			`${HTR} (2 readings earlier)`,
		]);
		const [here, there] = textsIn(volume);
		expect([here.texts.get(HTR)?.id, here.texts.get(before)]).toEqual([later.id, null]);
		expect([there.texts.get(HTR), there.texts.has(twice)]).toEqual([null, false]);
	});

	it('are told apart by what a person had the model asked', () => {
		const prompt = { words: 'Behåll långt s.' };
		for (const page of volume.pages.slice(0, 2)) {
			add(page, { file: 'a.xml', lines: ['right'] });
			add(page, { model: 'Qwen', lines: ['old'] });
			say(page, { model: 'Qwen', prompt, lines: ['new'] });
		}
		// Here it was the other way round, and twice in the same words.
		const [, , third] = volume.pages;
		add(third, { file: 'a.xml', lines: ['right'] });
		add(third, { model: 'Qwen', prompt, lines: ['old'] });
		add(third, { model: 'Qwen', prompt, lines: ['new'] });
		say(third, { model: 'Qwen', lines: ['newest'] });
		expect(
			readings(FROM_FILES).map(([source, pages]) => [nameOf(source as Source), pages]),
		).toEqual([
			['Qwen · “Behåll långt s.”', 3],
			['Qwen', 3],
			['Qwen (earlier reading) · “Behåll långt s.”', 1],
		]);
	});

	it('are told apart also where two prompts begin alike', () => {
		const alike = 'Läs sidan. Behåll långt s. Skriv av rad för rad, och lägg inget till. Skriv u ';
		const [page] = volume.pages;
		add(page, { file: 'a.xml', lines: ['right'] });
		for (const how of ['med båge.', 'utan båge.'])
			add(page, { model: 'Qwen', prompt: { words: alike + how }, lines: [how] });
		const all = readings(FROM_FILES).map(([source]) => source as Source);
		expect(new Set(all.map((source) => nameOf(source))).size).toBe(1);
		expect(all.map((source) => nameOf(source, all))).toEqual([
			'Qwen · “… Skriv u utan båge.”',
			'Qwen · “… Skriv u med båge.”',
		]);
		expect(all.map((source) => readingOf(source).prompts)).toEqual([
			[{ words: `${alike}utan båge.` }],
			[{ words: `${alike}med båge.` }],
		]);
	});

	it('are none of a page that nothing was read of', () => {
		add(volume.pages[0], { file: '1.xml', lines: ['a'] });
		expect(yardsticks()).toEqual([]);
	});

	it('are none of a page that is being read: its text is not all there', () => {
		const [page] = volume.pages;
		say(page, { model: HTR, lines: ['a'] });
		add(page, { file: '1.xml', lines: ['b'] });
		library.hold(page);
		expect(yardsticks()).toEqual([]);
		library.release(page);
		expect(yardsticks()).toEqual([[FROM_FILES, 1]]);
	});
});

it('each source has a name that says what it is', () => {
	expect([FROM_FILES, CHECKED].map((source) => nameOf(source))).toEqual([
		'Imported transcriptions',
		'Pages you have checked',
	]);
	expect(nameOf('Nemotron\nTridis')).toBe('Nemotron, Tridis');
	expect(nameOf('')).toBe('Model not known');
	// What it was asked is a thing by itself where there is room for that.
	const asked = originOf({ models: ['Qwen'], prompts: [{ words: 'Läs.' }] });
	expect(namesOf(`${asked}\t2`)).toEqual({ name: 'Qwen (2 readings earlier)', asked: '“Läs.”' });
	expect(namesOf(CHECKED)).toEqual({ name: 'Pages you have checked', asked: null });
});

describe('the two texts that a figure is of', () => {
	const beside = (page: ImageDocument, against: Source, reading = HTR) => {
		const texts = textsIn(volume).find((its) => its.page === page)!;
		const both = besideEachOther(texts, against, reading);
		return both && [both.own, both.other].map(({ id }) => id);
	};
	const [HERE, READ] = ['', 'read:'];

	it('are what is on the page, at the left, and the right one or what was read', () => {
		const [first, second] = volume.pages;
		say(first, { model: HTR, lines: ['a'] });
		const right = add(first, { file: '1.xml', lines: ['b'] });
		say(second, { file: '2.xml', lines: ['b'] });
		const read = add(second, { model: HTR, lines: ['a'] });
		expect(beside(first, FROM_FILES)).toEqual([HERE, right.id]);
		expect(beside(second, FROM_FILES)).toEqual([HERE, read.id]);
	});

	it('are of a page that a person has corrected the same text twice: as it is, and as it was read', () => {
		const [page] = volume.pages;
		say(page, { model: HTR, lines: [{ text: 'b', read: 'a', edited: true }] });
		expect(beside(page, CHECKED)).toEqual([HERE, READ]);
		// The figure is of what was read, and so are the texts.
		const right = add(page, { file: '1.xml', lines: ['c'] });
		expect(beside(page, FROM_FILES)).toEqual([READ, right.id]);
	});

	it('may both be others than the one on the page', () => {
		const [page] = volume.pages;
		say(page, { model: 'Tridis', lines: ['x'] });
		const read = add(page, { model: HTR, lines: ['a'] });
		const right = add(page, { file: '1.xml', lines: ['b'] });
		expect(beside(page, FROM_FILES)).toEqual([read.id, right.id]);
	});

	it('are none where nothing is corrected, or the page has none from there', () => {
		const [page] = volume.pages;
		say(page, { model: HTR, lines: [{ text: 'a', checked: true }] });
		expect(beside(page, CHECKED)).toBeNull();
		expect(beside(page, FROM_FILES)).toBeNull();
	});
});
