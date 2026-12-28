/** What a person is told of files that the app has no copy of. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Volume } from '#lib/library/library.svelte.ts';

interface Told {
	id: string;
	description: string;
	duration: number;
	action: { label: string; onClick: () => void };
}
const { chooseMissing, copyAgain, dismiss, lostOf, missingOf, warning } = vi.hoisted(() => ({
	chooseMissing: vi.fn(async () => {}),
	copyAgain: vi.fn(async () => {}),
	dismiss: vi.fn<(id: string) => void>(),
	lostOf: vi.fn<(volume: Volume) => { name: string }[]>(),
	missingOf: vi.fn<(volume: Volume) => { name: string }[]>(),
	warning: vi.fn<(title: string, how: Told) => void>(),
}));
vi.mock('#lib/library/library.svelte.ts', () => ({ library: { copyAgain, lostOf, missingOf } }));
vi.mock('#lib/start/open.ts', () => ({ chooseMissing }));
vi.mock('@ui-kit/core/toast', () => ({ toast: { dismiss, warning } }));

const { tellLost } = await import('./lost-files.ts');
const volume = { id: 'files-a1' } as Volume;
/** Say that these of the volume are lost. */
function tell(names: string[], of = volume, missing: string[] = []): void {
	lostOf.mockReturnValueOnce(names.map((name) => ({ name })));
	missingOf.mockReturnValueOnce(missing.map((name) => ({ name })));
	tellLost(of);
}

beforeEach(() => vi.clearAllMocks());

describe('files that could not be copied', () => {
	it('are told of until the person has seen it, one by its name and several by their number', () => {
		tell(['a.jpg']);
		tell(['a.jpg', 'b.jpg']);
		const [[one, how], [several, { description }]] = warning.mock.calls;
		expect(one).toContain('a.jpg');
		expect([several, description]).toEqual([
			expect.stringMatching(/^2 files/),
			expect.stringContaining('a.jpg among them'),
		]);
		expect(how.duration).toBe(Infinity);
	});

	it('are told of once for each volume', () => {
		tell(['a.jpg']);
		tell(['b.jpg']);
		tell(['c.jpg'], { id: 'files-b2' } as Volume);
		const [first, again, other] = warning.mock.calls.map(([, { id }]) => id);
		expect([again === first, other === first]).toEqual([true, false]);
	});

	it('are told of no longer once they are there', () => {
		tell(['a.jpg']);
		tell([]);
		expect(warning).toHaveBeenCalledTimes(1);
		expect(dismiss).toHaveBeenCalledExactlyOnceWith(warning.mock.calls[0][1].id);
	});

	it('are tried again when the person says so', () => {
		tell(['a.jpg']);
		expect(copyAgain).not.toHaveBeenCalled();
		warning.mock.calls[0][1].action.onClick();
		expect(copyAgain).toHaveBeenCalledExactlyOnceWith(volume);
	});
});

describe('files that an earlier visit had not copied', () => {
	it('are told of, with the way to choose them once more', () => {
		tell([], volume, ['a.jpg']);
		tell([], volume, ['a.jpg', 'b.jpg']);
		const [[one, { description, action }], [several]] = warning.mock.calls;
		expect([one, several]).toEqual(['a.jpg is missing', '2 files are missing']);
		expect(description).toMatch(/^The app was closed before it was copied\./);
		action.onClick();
		expect(chooseMissing).toHaveBeenCalledExactlyOnceWith(volume);
		expect(copyAgain).not.toHaveBeenCalled();
	});

	it('come after those that could not be copied now', () => {
		tell(['c.jpg'], volume, ['a.jpg', 'b.jpg']);
		expect(warning.mock.calls[0][0]).toBe('c.jpg could not be copied');
	});
});
