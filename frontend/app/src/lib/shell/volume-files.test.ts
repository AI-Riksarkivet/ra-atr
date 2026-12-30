/** Saving a volume as a file and opening it, and what a person is told and asked meanwhile. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NewFile } from '#lib/computer.ts';
import type { SavedVolume } from '#lib/library/volume-file.ts';
import { hearNotes } from '#lib/log/note.fixtures.ts';
import type { ImageDocument } from '#lib/types.ts';

const { ask, library, readVolume, reading, saveFile, said, toast } = vi.hoisted(() => {
	interface Notice {
		kind: string;
		title: string;
		id?: string;
		description?: string;
		action?: object;
		duration?: number;
	}
	/** What stands in the corner of the window. One with the id of another takes its place, and leaves what it does not name. */
	const said = new Map<string, Notice>();
	const say = (kind: string) => (title: string, about?: Partial<Notice>) => {
		const id = about?.id ?? title;
		said.set(id, { ...said.get(id), ...about, kind, title });
	};
	return {
		said,
		toast: {
			loading: vi.fn(say('loading')),
			success: say('success'),
			warning: say('warning'),
			error: say('error'),
			dismiss: (id: string) => said.delete(id),
		},
		ask: vi.fn(async (_: { title: string; body: string; warning?: string }) => true),
		library: {
			volume: vi.fn((_: string): object | undefined => undefined),
			scansOf: vi.fn(),
			keptVolume: vi.fn(() => ({ id: 'files-a1' })),
			addSaved: vi.fn((saved: { volume: object }) => ({ ...saved.volume, opened: true })),
		},
		reading: { leave: vi.fn() },
		saveFile: vi.fn(),
		readVolume: vi.fn(),
	};
});
vi.mock('@ui-kit/core/toast', () => ({ toast }));
vi.mock('#lib/computer.ts', () => ({ saveFile }));
vi.mock('#lib/engine/reading.svelte.ts', () => ({ reading }));
vi.mock('./question.svelte.ts', () => ({ ask }));
vi.mock('#lib/library/library.svelte.ts', () => ({
	library,
	titleOf: ({ title }: { title: string }) => title,
	nameOfFile: ({ title }: { title: string }) => title,
}));
vi.mock('#lib/library/volume-file.ts', () => ({
	readVolume,
	VOLUME_FILE: '.ra-atr',
	// It asks for one scan after the other.
	writeVolume: async (_: object, scans: AsyncIterable<{ picture: Blob | null }>) => {
		const parts: string[] = [];
		for await (const { picture } of scans) parts.push(picture ? await picture.text() : '-');
		return new Blob([parts.join('')]);
	},
}));

const { isBeingSaved, openVolume, saveVolume } = await import('./volume-files.svelte.ts');

type Volume = Parameters<typeof saveVolume>[0];

const pageOf = (pageNumber: number, lines: object[] = []): ImageDocument =>
	({
		id: `files-a1/${pageNumber}`,
		volumeId: 'files-a1',
		pageNumber,
		groups: lines.length > 0 ? [{ id: 'g', lineIds: lines.map((_, i) => i) }] : [],
		lines: lines.map((its, id) => ({ id, text: '', complete: true, ...its })),
	}) as unknown as ImageDocument;
const volumeOf = (kind: Volume['kind'], pages: ImageDocument[]): Volume => ({
	id: 'files-a1',
	title: 'Brev',
	kind,
	addedAt: 1,
	pages,
});

/** What stands there now: what kind of notice each is, and what it says. */
const notices = () =>
	[...said.values()].map(({ kind, title, description }) => [kind, title, description]);

/** The button that shows the file in its folder. */
const SHOW = { label: 'Show in folder', onClick: () => {} };

/** What was written where the person said. */
let written: { name: string; text: string } | null;

beforeEach(() => {
	vi.clearAllMocks();
	said.clear();
	written = null;
	ask.mockResolvedValue(true);
	library.volume.mockReturnValue(undefined);
	library.scansOf.mockImplementation(async function* ({ pages }: Volume) {
		for (const { pageNumber } of pages)
			yield { scan: { pageNumber }, picture: new Blob([String(pageNumber)]) };
	});
	saveFile.mockImplementation(async ({ name, bytes }: NewFile) => {
		written = { name, text: await (await (bytes as () => Promise<Blob>)()).text() };
		return { action: SHOW };
	});
});

describe('saving a volume', () => {
	const volume = volumeOf(
		'files',
		[1, 2, 3, 4].map((n) => pageOf(n)),
	);

	it('says how far it is, and in the same place that it is done', async () => {
		await saveVolume(volume);
		expect(written).toEqual({ name: 'Brev.ra-atr', text: '1234' });
		const shares = toast.loading.mock.calls.map(([, about]) => about?.description);
		expect(shares).toEqual(['0 %', '25 %', '50 %', '75 %']);
		expect(notices()).toEqual([
			['success', 'The whole volume is saved', expect.stringContaining('the pictures, the text')],
		]);
		expect([...said.values()][0]).toMatchObject({ action: SHOW });
		// It is told here, and once.
		expect(saveFile).toHaveBeenCalledExactlyOnceWith(expect.anything(), { quietly: true });
	});

	it('says so at once, also where the first scan is waited for', async () => {
		let goOn = () => {};
		library.scansOf.mockImplementation(async function* () {
			await new Promise<void>((resolve) => (goOn = resolve));
			yield { scan: { pageNumber: 1 }, picture: new Blob(['1']) };
		});
		const isSaved = saveVolume(volume);
		await vi.waitFor(() => expect(notices()).toEqual([['loading', 'Saving Brev', '0 %']]));
		goOn();
		await isSaved;
		expect(notices().map(([kind]) => kind)).toEqual(['success']);
	});

	it('says no more often how far it is than that changes', async () => {
		await saveVolume(
			volumeOf(
				'files',
				Array.from({ length: 450 }, (_, i) => pageOf(i + 1)),
			),
		);
		expect(toast.loading).toHaveBeenCalledTimes(100);
	});

	it('stays on the screen while it is done once more', async () => {
		await saveVolume(volume);
		const meanwhile: unknown[] = [];
		toast.loading.mockImplementationOnce((title, about) => {
			said.set(about!.id!, { ...said.get(about!.id!), ...about, kind: 'loading', title });
			meanwhile.push(said.get(about!.id!)!.duration);
		});
		await saveVolume(volume);
		expect(meanwhile).toEqual([Infinity]);
	});

	it('is one thing at a time for a volume, which knows of it', async () => {
		const [first, second] = [saveVolume(volume), saveVolume(volume)];
		expect(isBeingSaved(volume)).toBe(true);
		await Promise.all([first, second]);
		expect(saveFile).toHaveBeenCalledTimes(1);
		expect(isBeingSaved(volume)).toBe(false);
	});

	it('says nothing to a person who gave it up', async () => {
		saveFile.mockResolvedValue(null);
		await saveVolume(volume);
		expect([said.size, isBeingSaved(volume)]).toEqual([0, false]);
	});

	it('names the scans whose pictures could not be had', async () => {
		library.scansOf.mockImplementation(async function* () {
			for (const n of [1, 2, 3])
				yield { scan: { pageNumber: n }, picture: null, isMissing: n === 2 };
		});
		await saveVolume(volume);
		expect(notices()).toEqual([['warning', expect.stringMatching(/\b2\b/), undefined]]);
	});

	it('says why it could not be done', async () => {
		saveFile.mockRejectedValue(new Error('No space left on device'));
		await saveVolume(volume);
		expect(notices()).toEqual([
			['error', expect.any(String), expect.stringContaining('No space left on device')],
		]);
		expect(isBeingSaved(volume)).toBe(false);
	});

	it('is noted with how much it was, and not what it is called', async () => {
		const notes = hearNotes();
		await saveVolume(volume);
		saveFile.mockResolvedValueOnce(null);
		await saveVolume(volume);
		saveFile.mockRejectedValueOnce(new Error('No space left on device'));
		await saveVolume(volume);
		const facts = { kind: 'files', pages: 4 };
		expect(notes).toMatchObject([
			{
				level: 'info',
				name: 'volume.save',
				facts: { ...facts, outcome: 'saved', missing: 0 },
				took: expect.any(Number),
			},
			{
				level: 'error',
				name: 'volume.save',
				facts: { ...facts, outcome: 'failed' },
				fault: { message: 'No space left on device' },
			},
		]);
		expect(JSON.stringify(notes)).not.toContain('Brev');
	});
});

describe('opening a file with a volume', () => {
	const file = new File([], 'Brev.ra-atr');
	const savedOf = (over: Partial<SavedVolume> = {}): SavedVolume => ({
		at: new Date('2026-12-20T10:00:00'),
		volume: { ...volumeOf('files', []), pages: [{ number: 1 }] },
		scans: [{ ...pageOf(1, [{ checked: true }, {}]), right: pageOf(1, [{ edited: true }]) }],
		pictures: new Map(),
		texts: [],
		missing: { texts: [], versions: [], pictures: [] },
		...over,
	});
	beforeEach(() => void readVolume.mockResolvedValue(savedOf()));

	it('needs no question where that volume is not open, or nothing has been done on it', async () => {
		expect(await openVolume(file)).toMatchObject({ id: 'files-a1', opened: true });
		library.volume.mockReturnValue(volumeOf('files', [pageOf(1), pageOf(2)]));
		expect(await openVolume(file)).toMatchObject({ opened: true });
		// The examples come read already.
		library.volume.mockReturnValue(volumeOf('examples', [pageOf(1, [{}])]));
		expect(await openVolume(file)).toMatchObject({ opened: true });
		expect(ask).not.toHaveBeenCalled();
		// Nor is there anything to tell.
		expect(notices()).toEqual([]);
	});

	it('asks before it takes the place of one that a person has worked on, and says what is in both', async () => {
		const partly = { ...pageOf(2, [{}]), reads: [{ status: 'incomplete', whole: true }] };
		const pages = [pageOf(1, [{ edited: true }]), partly as unknown as ImageDocument, pageOf(3)];
		const open = volumeOf('files', pages);
		library.volume.mockReturnValue(open);
		expect(await openVolume(file)).toMatchObject({ opened: true });
		const [{ body, warning }] = ask.mock.calls[0];
		expect(warning).toBeUndefined();
		expect(body).toMatch(/Here: 2 read pages, 1 line corrected, checked or tagged/);
		expect(body).toMatch(/Dec 20, 2026.*: 2 read pages, 2 lines corrected, checked or tagged/);
		// It is read no further.
		expect(reading.leave).toHaveBeenCalledExactlyOnceWith(open);
		ask.mockClear();
		library.volume.mockReturnValue(volumeOf('examples', [pageOf(1, [{ checked: true }])]));
		await openVolume(file);
		expect(ask).toHaveBeenCalledOnce();
	});

	it('leaves everything as it is for a person who keeps the one that is here', async () => {
		library.volume.mockReturnValue(volumeOf('files', [pageOf(1, [{}])]));
		ask.mockResolvedValue(false);
		expect(await openVolume(file)).toBeNull();
		expect(reading.leave).not.toHaveBeenCalled();
		expect(library.addSaved).not.toHaveBeenCalled();
	});

	it('says what is missing in the file before anything gives way to it', async () => {
		library.volume.mockReturnValue(volumeOf('files', [pageOf(1, [{}])]));
		const missing = { texts: [3], versions: [2, 4], pictures: [1] };
		readVolume.mockResolvedValue(savedOf({ missing }));
		ask.mockResolvedValue(false);
		await openVolume(file);
		const [{ warning }] = ask.mock.calls[0];
		expect(warning).toMatch(/not whole.*text of page 3 .*2 pages.*2 and 4.*picture of page 1 /s);
		expect([library.addSaved.mock.calls, notices()]).toEqual([[], []]);
	});

	it('asks, too, where nothing has been read here, but the pictures would be lost', async () => {
		library.volume.mockReturnValue(volumeOf('files', [pageOf(1)]));
		const missing = { texts: [], versions: [], pictures: [1] };
		readVolume.mockResolvedValue(savedOf({ missing }));
		await openVolume(file);
		expect(ask).toHaveBeenCalledOnce();
	});

	it('names the pages whose texts are missing once it is open', async () => {
		// Of the pictures the library tells, which lets the person choose them again.
		const missing = { texts: [3, 8], versions: [2], pictures: [1] };
		readVolume.mockResolvedValue(savedOf({ missing }));
		await openVolume(file);
		const [[kind, title, description], ...more] = notices();
		expect([kind, title, more]).toEqual(['warning', expect.stringMatching(/not whole/), []]);
		expect(description).toMatch(/3 and 8.*page 2/);
		expect(description).not.toMatch(/picture/);
		// Until it is closed: there is no other word of them.
		expect([...said.values()].map(({ duration }) => duration)).toEqual([Infinity]);
		said.clear();
		readVolume.mockResolvedValue(savedOf({ missing: { texts: [], versions: [], pictures: [1] } }));
		await openVolume(file);
		expect(notices()).toEqual([]);
	});

	it('says how far it is where that takes a while, until it is there', async () => {
		vi.useFakeTimers();
		const meanwhile: unknown[] = [];
		readVolume.mockImplementation(async (_: File, onread: (share: number) => void) => {
			vi.advanceTimersByTime(1000);
			onread(0.555);
			meanwhile.push(...notices());
			return savedOf();
		});
		ask.mockImplementation(async () => {
			// While it is asked for something, it opens nothing.
			meanwhile.push(said.size);
			return true;
		});
		library.volume.mockReturnValue(volumeOf('files', [pageOf(1, [{}])]));
		await openVolume(file);
		expect(meanwhile).toEqual([['loading', 'Opening Brev.ra-atr', '55 %'], 0]);
		vi.useRealTimers();
	});

	it('leaves no notice behind when there is no volume in it', async () => {
		readVolume.mockRejectedValue(new Error('other'));
		await expect(openVolume(file)).rejects.toThrow('other');
		expect([said.size, library.addSaved.mock.calls.length]).toEqual([0, 0]);
	});
});
