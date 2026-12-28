// @vitest-environment node
/** What a person is told who chooses the transcription of a page. */
import { beforeEach, expect, it, vi } from 'vitest';
import type { ImageDocument } from '#lib/types.ts';
import type { Dropped } from '#lib/ui/drop-zone/index.ts';
import { fileOf } from './fixtures.ts';

const { chosen, warned } = vi.hoisted(() => ({
	/** What the person chooses in the computer's dialog. */
	chosen: { files: null as Dropped | null },
	warned: [] as string[],
}));
vi.mock('$app/navigation', () => ({ goto: async () => {} }));
vi.mock('#lib/computer.ts', () => ({ askForFiles: async () => chosen.files }));
vi.mock('@ui-kit/core/toast', () => ({
	toast: { warning: (text: string) => void warned.push(text) },
}));
vi.mock('#lib/ui/drop-zone/index.ts', () => import('#lib/ui/drop-zone/files.ts'));
const importFiles = vi.hoisted(() => vi.fn());
vi.mock('./import.ts', () => ({ ImportError: class extends Error {}, importFiles }));

const { ImportError } = await import('./import.ts');
const { askForText } = await import('./ask.ts');

const page = { id: 'R1/1' } as ImageDocument;
beforeEach(() => {
	warned.length = 0;
	importFiles.mockReset();
});

it('imports what was chosen for the page', async () => {
	const text = fileOf('0012.xml');
	chosen.files = { files: [text, fileOf('0012.jpg')] };
	await askForText(page);
	expect(importFiles).toHaveBeenCalledOnce();
	const [{ files }, to] = importFiles.mock.lastCall!;
	expect([files, to, warned]).toEqual([[text], page, []]);
});

it('says nothing when nothing was chosen', async () => {
	chosen.files = null;
	await askForText(page);
	expect([importFiles.mock.calls, warned]).toEqual([[], []]);
});

it('says why nothing of it can be imported', async () => {
	chosen.files = { files: [fileOf('0012.jpg')] };
	await askForText(page);
	expect(importFiles).not.toHaveBeenCalled();
	chosen.files = { files: [fileOf('0012.txt')] };
	importFiles.mockRejectedValue(new ImportError('There is no text of a page in 0012.txt.'));
	await askForText(page);
	expect(warned).toEqual([
		'0012.jpg is of a kind that cannot be imported. Take PAGE XML, ALTO or plain text.',
		'There is no text of a page in 0012.txt.',
	]);
});
