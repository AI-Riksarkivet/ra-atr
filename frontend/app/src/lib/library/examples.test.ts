import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ImageDocument } from '#lib/types.ts';
import { EXAMPLES, EXAMPLES_ID, readingIn } from './examples.ts';
import type { KeptVolume } from './shelf.ts';

/** What the browser has kept from the visits before. */
const { kept, shelf } = vi.hoisted(() => {
	const kept = { volumes: [] as KeptVolume[], notes: new Map<string, string>() };
	return {
		kept,
		shelf: {
			volumes: async () => kept.volumes,
			scans: async () => [],
			thumbs: async () => new Map(),
			files: async () => [],
			keepVolume: async () => {},
			keepScans: async () => {},
			remove: async () => {},
		},
	};
});
vi.mock('./shelf.ts', () => ({ Shelf: { open: async () => shelf } }));

const fileOf = (path: string): string => readFileSync(`static/${path}`, 'utf8');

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
