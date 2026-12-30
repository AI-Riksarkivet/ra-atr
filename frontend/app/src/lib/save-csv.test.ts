import { afterEach, describe, expect, it, vi } from 'vitest';
import type { NewFile, Saved } from './computer.ts';
import { saveCsv } from './save-csv.ts';

const { saveFile, toast } = vi.hoisted(() => ({
	saveFile: vi.fn<(file: NewFile) => Promise<Saved | null>>(),
	toast: { error: vi.fn() },
}));
vi.mock('#lib/computer.ts', () => ({ saveFile }));
vi.mock('@ui-kit/core/toast', () => ({ toast }));
vi.mock('#lib/shell/at-work.svelte.ts', () => ({
	atWork: { writing: (work: () => Promise<unknown>) => work() },
}));

afterEach(() => vi.clearAllMocks());

describe('a table as a file for a spreadsheet', () => {
	it('is saved under a name that a file can have', async () => {
		saveFile.mockResolvedValue({ action: undefined });
		await saveCsv('Räkenskaper 1/2', 'år,summa');
		const [file] = saveFile.mock.lastCall!;
		expect(file).toMatchObject({ name: 'Räkenskaper 1_2.csv', type: 'text/csv' });
		expect(new TextDecoder().decode(file.bytes as Uint8Array)).toBe('år,summa');
		expect(toast.error).not.toHaveBeenCalled();
	});

	it('is told of where the computer does not take it, and the log gets to know as well', async () => {
		saveFile.mockRejectedValue(new Error('no space left on device'));
		await expect(saveCsv('Bok', '')).rejects.toThrow('no space left');
		expect(toast.error).toHaveBeenCalledWith(expect.any(String), {
			description: 'Error: no space left on device',
		});
	});
});
