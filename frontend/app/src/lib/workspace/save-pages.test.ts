/** Which pages a file has when the unread ones are read for it first. The reading is a stand-in. */
import { partsOf } from '@ra-atr/document';
import { beforeEach, expect, it, vi } from 'vitest';
import { t } from '#lib/i18n.svelte.ts';
import { edits } from '#lib/library/edits.svelte.ts';
import { library, type Volume } from '#lib/library/library.svelte.ts';
import type { ImageDocument } from '#lib/types.ts';
import { readAndSave } from './save-pages.svelte.ts';

const { reading, readPages, saved, said, settle } = vi.hoisted(() => ({
	reading: {
		stopped: false,
		unread: (pages: readonly ImageDocument[]) => pages.filter(({ groups }) => groups.length === 0),
		isAsked: () => false,
	},
	readPages: vi.fn(),
	saved: [] as { name: string; type: string; file: Blob }[],
	said: [] as string[],
	settle: vi.fn(),
}));
vi.mock('#lib/engine/reading.svelte.ts', () => ({ reading }));
vi.mock('#lib/engine/engine.svelte.ts', () => ({ engine: { phase: 'off' } }));
vi.mock('#lib/scans/scans.svelte.ts', () => ({ PATIENCE: 1000, scans: { isOn: true, settle } }));
vi.mock('./read.ts', () => ({ readPages }));
vi.mock('@ui-kit/core/toast', () => ({ toast: (text: string) => void said.push(text) }));
vi.mock('#lib/computer.ts', () => ({
	saveFile: async (file: { name: string; type: string; bytes: () => Promise<Blob> }) => {
		saved.push({ name: file.name, type: file.type, file: await file.bytes() });
		return true;
	},
}));

const size = { width: 1000, height: 1000 };
let volume: Volume;

/** The page says its own id. */
function write(page: ImageDocument): void {
	const bbox = { x: 0, y: 0, w: 900, h: 50, confidence: 1 };
	page.lines = [{ id: 0, bbox, text: page.id, confidence: 1, complete: true }];
	page.groups = [{ id: 'a', name: '', lineIds: [0], collapsed: false }];
}
function cut(page: ImageDocument): void {
	if (page.part || library.pagesBeside(page).length > 1) return;
	page.finding = { kind: 'opening', opening: 1, fold: 0.5, turns: [0] } as never;
	edits.arrange(page, partsOf({ as: 'pages', turn: 0, at: 0.5 }, size), false);
}

function open(scans: number): void {
	library.remove('R1');
	const pages = Array.from({ length: scans }, (_, i) => ({ number: i + 1, size }));
	volume = library.addArchive({ id: 'R1', title: 'Volume', pages });
}

beforeEach(() => {
	open(3);
	saved.length = 0;
	said.length = 0;
	settle.mockReset();
	// The first scan is an opening.
	readPages.mockReset().mockImplementation(async (pages: readonly ImageDocument[]) => {
		cut(volume.pages[0]);
		for (const page of new Set(pages.flatMap((page) => library.pagesBeside(page)))) write(page);
		return true;
	});
});

const save = (
	pages: readonly ImageDocument[],
	format: 'txt' | 'page' | 'md' = 'txt',
	pictures = false,
) => readAndSave(pages, { volume, format, joined: true, wholeWords: true, pictures }, true);
const text = () => saved[0]?.file.text();

it('an opening that was picked before it was cut has both of its pages in the file', async () => {
	await save(volume.pages.slice(0, 2));
	expect((await text())?.match(/R1\/\S+/g)).toEqual(['R1/1', 'R1/1-right', 'R1/2']);
});

it('one page of an opening that is cut already is alone in the file', async () => {
	cut(volume.pages[0]);
	await save([library.page('R1/1-right')!]);
	expect((await text())?.match(/R1\/\S+/g)).toEqual(['R1/1-right']);
});

it('there is no file where the model was not started after all, and the person is told', async () => {
	write(volume.pages[1]);
	readPages.mockResolvedValue(true);
	await save(volume.pages);
	expect(saved).toEqual([]);
	expect(said.at(-1)).toBe(t('export.brokenOff'));
});

it('an opening alone is packed as two files, and a single page is a file as it is', async () => {
	open(1);
	settle.mockImplementation(async (page: ImageDocument) => cut(page));
	await save(volume.pages, 'page');
	expect(saved[0]).toMatchObject({ name: 'R1_00001.zip', type: 'application/zip' });
	expect((await text())?.slice(0, 2)).toBe('PK');
	open(1);
	saved.length = 0;
	settle.mockImplementation(async (page: ImageDocument) => {
		page.finding = { kind: 'page', opening: 0, fold: 0.5, turns: [0] } as never;
	});
	readPages.mockImplementation(async (pages: readonly ImageDocument[]) => {
		for (const page of pages) write(page);
		return true;
	});
	await save(volume.pages, 'page');
	expect(saved[0]?.name).toMatch(/^R1_00001\.(page\.)?xml$/);
	expect((await text())?.slice(0, 5)).toBe('<?xml');
});

it('a word that is cut over two lines is whole in the file where that was asked for', async () => {
	readPages.mockImplementation(async (pages: readonly ImageDocument[]) => {
		for (const page of pages) {
			write(page);
			const [line] = page.lines;
			page.lines = ['Han kom un¬', 'der tiden'].map((text, id) => ({ ...line!, id, text }));
			page.groups[0]!.lineIds = [0, 1];
		}
		return true;
	});
	await save(volume.pages.slice(1, 2));
	expect(await text()).toBe('Han kom under\ntiden');
});

it('Markdown that is asked for with its pictures is a ZIP file, whether there are any or not', async () => {
	await save(volume.pages, 'md', true);
	expect(saved[0]).toMatchObject({ name: 'Volume.zip', type: 'application/zip' });
	expect((await text())?.slice(0, 2)).toBe('PK');
	saved.length = 0;
	await save(volume.pages, 'md');
	expect(saved[0]?.name).toBe('Volume.md');
});
