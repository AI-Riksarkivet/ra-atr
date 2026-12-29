import { readFileSync } from 'node:fs';
import { marginNotes, type Size } from '@ra-atr/document';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ImageDocument } from '#lib/types.ts';
import { EXAMPLES, EXAMPLES_ID, readingIn } from './examples.ts';
import { asScan } from './saved-shape.ts';
import type { KeptScan, KeptVolume } from './shelf.ts';

/** What the browser has kept from the visits before. */
const { kept, shelf } = vi.hoisted(() => {
	const kept = {
		volumes: [] as KeptVolume[],
		scans: [] as KeptScan[],
		notes: new Map<string, string>(),
	};
	return {
		kept,
		shelf: {
			volumes: async () => kept.volumes,
			scans: async () => kept.scans,
			thumbs: async () => new Map(),
			files: async () => [],
			keepVolume: async () => {},
			keepScans: async (scans: KeptScan[]) => void kept.scans.push(...structuredClone(scans)),
			remove: async () => {},
		},
	};
});
vi.mock('./shelf.ts', () => ({ Shelf: { open: async () => shelf } }));

const fileOf = (path: string): string => readFileSync(`static/${path}`, 'utf8');

/** What a JPEG says of its own size: that stands in the head of its frame, the height first. */
function sizeOf(file: Buffer): Size {
	let at = 2;
	while (![0xc0, 0xc1, 0xc2].includes(file[at + 1]!)) at += 2 + file.readUInt16BE(at + 2);
	return { width: file.readUInt16BE(at + 7), height: file.readUInt16BE(at + 5) };
}

it.each(EXAMPLES.map(({ name }) => name))(
	'%s can be saved in a volume and opened again',
	(name) => {
		const which = { volumeId: EXAMPLES_ID, pageNumber: 1, name };
		const { right, ...left } = readingIn(fileOf(`examples/${name}.json`));
		const scan = { ...left, ...which, ...(right && { right: { ...right, ...which } }) };
		const saved = JSON.stringify(scan, (_, value: unknown) =>
			value instanceof Float32Array ? Array.from(value) : value,
		);
		expect(asScan(JSON.parse(saved))).toEqual(scan);
	},
);

it('have one note in a margin, and nothing else is taken for one', () => {
	const found = EXAMPLES.flatMap(({ name }) => {
		const { right, ...left } = readingIn(fileOf(`examples/${name}.json`));
		return [left, ...(right ? [right] : [])].flatMap((page) =>
			marginNotes(page as ImageDocument).map(({ rect }) => [name, page.part?.side, rect]),
		);
	});
	expect(found).toEqual([['police-reports-1874', 'right', { x: 1223, y: 1046, w: 331, h: 323 }]]);
});

describe('what is told of them (static/examples/examples.json)', () => {
	const each = EXAMPLES.map((example) => [example.name, example] as const);

	it.each(each)('%s: says what it is and what to try, in both languages', (_name, example) => {
		for (const told of [example.title, example.about, example.try])
			for (const text of [told.en, told.sv]) expect(text).toMatch(/^\S.*\S$/);
		for (const text of [example.about, example.try].flatMap(({ en, sv }) => [en, sv]))
			expect(text).toMatch(/[.!?]$/);
	});

	it.each(each)('%s: has the size of its picture', (name, { size }) => {
		expect(size).toEqual(sizeOf(readFileSync(`static/examples/${name}.jpg`)));
	});

	it.each(each)('%s: says on what terms it is here, as THIRD_PARTY.md does', (name, { terms }) => {
		const row = readFileSync('../../THIRD_PARTY.md', 'utf8')
			.split('\n')
			.find((line) => line.startsWith(`| \`${name}.jpg\``));
		expect(terms.href).toMatch(/^https:\/\//);
		expect(row).toContain(terms.text);
	});

	it('the guide tells of every page, under the same name', () => {
		const guide = readFileSync('../../docs/start/examples.md', 'utf8');
		const told = [...guide.matchAll(/^## (\d+)\. (.+)$/gm)].map(([, number, title]) => [
			Number(number),
			title,
		]);
		expect(told).toEqual(EXAMPLES.map(({ title }, i) => [i + 1, title.en]));
	});

	it('the word that is to be put right was read as they say', () => {
		const { lines } = readingIn(fileOf('examples/letter-1882.json'));
		const { en, sv } = EXAMPLES[0]!.try;
		expect(lines[1]!.text).toMatch(/^Ålstrade /);
		for (const text of [en, sv])
			expect(text).toMatch(/^(Line|Rad) 2 .+[“”]Älskade”.+[“”]Ålstrade”/);
	});
});

describe('what is shipped as read', () => {
	const pages = EXAMPLES.flatMap(({ name }) => {
		const { right, ...first } = readingIn(fileOf(`examples/${name}.json`));
		return [[name, first], ...(right ? [[`${name}, right`, right] as const] : [])] as const;
	});

	it('has a picture beside it, and a small one', () => {
		for (const { name } of EXAMPLES)
			for (const path of [`examples/${name}.jpg`, `examples/small/${name}.jpg`])
				expect(fileOf(path).length, path).toBeGreaterThan(10_000);
	});

	it.each(pages)('%s: is all of the page, with nothing corrected', (_name, page) => {
		expect(page.reads).toMatchObject([{ whole: true, status: 'done' }]);
		expect(page.groups.flatMap(({ lineIds }) => lineIds).toSorted((a, b) => a - b)).toEqual(
			page.lines.map(({ id }) => id),
		);
		expect(
			page.lines.filter(({ edited, checked, complete }) => edited || checked || !complete),
		).toEqual([]);
	});

	it.each(pages)(
		'%s: says of each word where it stands, and how sure the model was',
		(_name, page) => {
			const { width, height } = page.imageSize!;
			const words = page.lines.flatMap(({ words = [] }) => words);
			expect(words.length).toBeGreaterThan(50);
			for (const { text, bbox, certainty, looked } of words) {
				expect(bbox!.w * bbox!.h, text).toBeGreaterThan(0);
				expect(bbox!.x + bbox!.w / 2, text).toBeLessThan(width);
				expect(bbox!.y + bbox!.h / 2, text).toBeLessThan(height);
				expect(certainty, text).toBeGreaterThan(0);
				expect(looked!.at, text).toBeInstanceOf(Float32Array);
			}
			// Laid on the ink already: nothing is left to do when the page is opened.
			expect(page.lines.every(({ placed }) => placed)).toBe(true);
		},
	);
});

describe('the volume of examples', () => {
	/** The app in a new window. */
	async function visit(files = fileOf) {
		vi.resetModules();
		vi.stubGlobal('fetch', async (url: string) => new Response(files(url.replace(/^\W*/, ''))));
		const { library, scanName, titleOf } = await import('./library.svelte.ts');
		await library.restore();
		return { library, scanName, titleOf };
	}
	const textOn = ({ lines }: ImageDocument): string => lines.map(({ text }) => text).join('\n');

	beforeEach(() => {
		kept.volumes = [];
		kept.scans = [];
		kept.notes.clear();
		vi.stubGlobal('addEventListener', () => {});
		vi.stubGlobal('localStorage', {
			getItem: (name: string) => kept.notes.get(name) ?? null,
			setItem: (name: string, value: string) => kept.notes.set(name, value),
		});
	});

	it('is there at the first visit, with every page read', async () => {
		const { library, titleOf } = await visit();
		const [volume] = library.volumes;
		expect(titleOf(volume)).toBe('Examples');
		const pages = volume.pages.map(({ id }) => id.replace(`${EXAMPLES_ID}/`, ''));
		expect(pages).toEqual(['1', '2', '2-right', '3', '4', '5', '5-right', '6']);
		expect(volume.pages.filter((page) => textOn(page) === '')).toEqual([]);
	});

	it('has its scans’ names, and their pictures for a place that a small one is too coarse for', async () => {
		const { library, scanName } = await visit();
		const [volume] = library.volumes;
		const [, , right] = volume.pages;
		expect(scanName(right, volume)).toBe('Police reports, 1874');
		const copy = await library.largerPicture(right, 880, new AbortController().signal);
		expect(copy?.src).toMatch(/examples\/police-reports-1874\.jpg$/);
		expect(() => copy?.free()).not.toThrow();
	});

	it('is not given again to a person who removed it, but when they ask', async () => {
		const first = await visit();
		first.library.remove(EXAMPLES_ID);
		const { library } = await visit();
		expect(library.volumes).toEqual([]);
		// The button is pressed twice.
		const [once, twice] = await Promise.all([library.addExamples(), library.addExamples()]);
		expect(once.pages).toHaveLength(8);
		expect(twice).toBe(once);
		expect(library.volumes).toHaveLength(1);
	});

	it('is not put among the volumes that are there already', async () => {
		kept.volumes = [{ id: 'files-1', title: 'Mine', kind: 'files', addedAt: 0, pages: [] }];
		const { library } = await visit();
		expect(library.volumes.map(({ id }) => id)).toEqual(['files-1']);
	});

	it('is read at the next visit where the first was left before its text was kept', async () => {
		const first = await visit();
		kept.volumes = [first.library.keptVolume(first.library.volumes[0])];
		// The volume and one page of it were kept, and what a person did there stays.
		kept.scans = kept.scans.filter(({ pageNumber }) => pageNumber === 1).slice(0, 1);
		kept.scans[0].lines[0].text = 'Corrected by hand';
		const { library } = await visit();
		const [volume] = library.volumes;
		expect(volume.pages.filter((page) => textOn(page) === '')).toEqual([]);
		expect(volume.pages[0].lines[0].text).toBe('Corrected by hand');
		await library.keepNow();
		expect(new Set(kept.scans.map(({ pageNumber }) => pageNumber)).size).toBe(6);
	});

	it('comes unread where its readings cannot be had', async () => {
		// What a server answers that has one page for every address.
		const { library } = await visit(() => '<!doctype html>');
		expect(library.volumes[0].pages.map(textOn)).toEqual(Array(6).fill(''));
	});

	it('keeps the name that a person gives it', async () => {
		const { library, titleOf } = await visit();
		library.rename(library.volumes[0], 'To try');
		expect(titleOf(library.volumes[0])).toBe('To try');
	});
});
