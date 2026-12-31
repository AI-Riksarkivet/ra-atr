// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Dropped } from '#lib/ui/drop-zone/files.ts';

const computer = vi.hoisted(() => ({
	isApp: true,
	/** What the computer has: the names in a folder, or null for a file. */
	disk: new Map<string, string[] | null>(),
	/** What it was asked for of its files, one after the other. */
	read: [] as string[],
	/** What is in a file, where that is more than its name. */
	large: new Map<string, Uint8Array>(),
	/** The files that are not there any more. */
	gone: new Set<string>(),
	/** What was written, in its pieces. */
	written: [] as (number | string)[],
	/** The disk is full. */
	isFull: false,
	place: '/hem/ny.txt' as string | null,
	/** What it was asked to let the person choose from, and what they chose. */
	asked: [] as object[],
	chosen: null as string | string[] | null,
	/** What the app has said of it. */
	said: [] as unknown[],
	tell: (_event: { payload: object }): void => {},
	/** Whether the window waits for the page before it closes. */
	waits: false,
	/** The window tells the page that it is to close. */
	closing: async (): Promise<void> => {},
	/** What it was told since: that the page has heard, and that it may go. */
	answers: [] as string[],
	stopped: 0,
	/** The files that it was to show in their folders, by their numbers. */
	shown: [] as number[],
	/** The volumes that were opened from outside, and that the page has not taken. */
	opened: [] as string[],
	/** The window tells the page that there are some. */
	tellOpened: async (): Promise<void> => {},
	/** Whose size was asked for. */
	sized: [] as string[],
}));
const { disk } = computer;

vi.mock('@ui-kit/core/toast', () => ({
	toast: {
		success: (_: string, about: object) => void computer.said.push(about),
		error: (_: string, about: object) => void computer.said.push(about),
	},
}));
vi.mock('@tauri-apps/api/core', () => ({
	isTauri: () => computer.isApp,
	invoke: async (
		command: string,
		given: ArrayBuffer | { on?: boolean; isWhole?: boolean },
		options?: { headers: { file: string } },
	) => {
		if (command === 'take_opened') return computer.opened.splice(0);
		if (command === 'save_begin') return computer.place && [7, computer.place];
		if (command === 'save_piece') {
			if (computer.isFull) throw 'no space left';
			expect(options).toEqual({ headers: { file: '7' } });
			return void computer.written.push((given as ArrayBuffer).byteLength);
		}
		if (command === 'save_show') {
			if (computer.isFull) throw 'no such file';
			return void computer.shown.push((given as { id: number }).id);
		}
		const { on, isWhole } = given as { on?: boolean; isWhole?: boolean };
		if (command === 'save_end') return void computer.written.push(isWhole ? 'whole' : 'given up');
		computer.waits = !!on;
		computer.answers.push(on ? 'waits' : 'goes');
	},
}));
vi.mock('@tauri-apps/api/path', () => ({
	basename: async (path: string) => path.split('/').filter(Boolean).at(-1),
	sep: () => '/',
}));
vi.mock('@tauri-apps/plugin-fs', () => {
	const at = (path: string): string[] | null => {
		if (/\/\./.test(path)) throw `forbidden path: ${path}`;
		if (computer.gone.has(path)) throw `failed to open file at path: ${path} with error: gone`;
		return disk.get(path)!;
	};
	const bytesOf = (path: string) => computer.large.get(path) ?? new TextEncoder().encode(path);
	return {
		SeekMode: { Start: 0 },
		stat: async (path: string) => {
			computer.sized.push(path);
			return { isDirectory: Array.isArray(at(path)), size: bytesOf(path).length };
		},
		readDir: async (path: string) =>
			at(path)!.map((name) => {
				const isDirectory = !!disk.get(`${path}/${name}`);
				// A link is neither, wherever it leads.
				const isSymlink = name.startsWith('link');
				return { name, isDirectory, isSymlink, isFile: !isDirectory && !isSymlink };
			}),
		readFile: async (path: string) => {
			at(path);
			computer.read.push(`all of ${path}`);
			return bytesOf(path);
		},
		open: async (path: string) => {
			at(path);
			computer.read.push(`open ${path}`);
			let rest = bytesOf(path);
			return {
				seek: async (to: number) => void (rest = rest.subarray(to)),
				read: async (into: Uint8Array) => {
					// It may give less than was asked for.
					const part = rest.subarray(0, Math.min(into.length, 10_000_000));
					into.set(part);
					rest = rest.subarray(part.length);
					computer.read.push(`${part.length} of ${into.length}`);
					return part.length === 0 ? null : part.length;
				},
				close: async () => void computer.read.push('close'),
			};
		},
	};
});
vi.mock('@tauri-apps/plugin-dialog', () => ({
	open: async (options: object) => {
		computer.asked.push(options);
		return computer.chosen;
	},
}));
vi.mock('@tauri-apps/api/webview', () => ({
	getCurrentWebview: () => ({
		onDragDropEvent: async (listener: typeof computer.tell) => {
			computer.tell = listener;
			return () => (computer.stopped += 1);
		},
	}),
}));

vi.mock('@tauri-apps/api/window', () => ({
	getCurrentWindow: () => ({
		listen: async (event: string, listener: () => Promise<void>) => {
			computer[event === 'opened' ? 'tellOpened' : 'closing'] = listener;
			return () => {};
		},
		destroy: async () => void computer.answers.push('closed'),
	}),
}));

const names = ({ files, folder }: Dropped) => [files.map(({ name }) => name), folder];

beforeEach(() => {
	vi.resetModules();
	Object.assign(computer, { isApp: true, read: [], written: [], stopped: 0, place: '/hem/ny.txt' });
	Object.assign(computer, { said: [], asked: [], chosen: null, waits: false, answers: [] });
	computer.sized = [];
	computer.shown = [];
	computer.isFull = false;
	computer.large.clear();
	computer.gone.clear();
	disk.clear();
	disk.set('/hem/Brev', ['sida 10.jpg', 'sida 2.jpg', 'anteckning.txt', '.thumbnails', 'mapp 2']);
	disk.get('/hem/Brev')!.push('link.jpg');
	disk.set('/hem/Brev/mapp 2', ['sida 1.jpg']);
	for (const file of ['Brev/anteckning.txt', 'Brev/mapp 2/sida 1.jpg', 'a.jpg', 'b.jpg'])
		disk.set(`/hem/${file}`, null);
});

describe('a window that is closed while there is something to lose', () => {
	const mayClose = vi.fn<() => Promise<boolean>>();

	it('has the browser ask in its own words, until there is nothing left', async () => {
		computer.isApp = false;
		const page = new EventTarget();
		vi.stubGlobal('addEventListener', page.addEventListener.bind(page));
		vi.stubGlobal('removeEventListener', page.removeEventListener.bind(page));
		const closes = () => page.dispatchEvent(new Event('beforeunload', { cancelable: true }));
		const { askBeforeClosing } = await import('./computer.ts');
		expect(closes()).toBe(true);
		const stop = askBeforeClosing(mayClose);
		expect(closes()).toBe(false);
		stop();
		expect(closes()).toBe(true);
		expect(mayClose).not.toHaveBeenCalled();
		vi.unstubAllGlobals();
	});

	it('is the app to ask on the desktop', async () => {
		const { askBeforeClosing } = await import('./computer.ts');
		const stop = askBeforeClosing(mayClose);
		await vi.waitFor(() => expect(computer.waits).toBe(true));
		computer.answers = [];
		mayClose.mockResolvedValueOnce(false);
		await computer.closing();
		expect(computer.answers).toEqual(['waits']);
		mayClose.mockResolvedValueOnce(true);
		await computer.closing();
		expect(computer.answers).toEqual(['waits', 'waits', 'closed']);
		stop();
		await vi.waitFor(() => expect(computer.waits).toBe(false));
	});

	it('says that it was heard before the person has answered', async () => {
		const { askBeforeClosing } = await import('./computer.ts');
		const { promise, resolve } = Promise.withResolvers<boolean>();
		askBeforeClosing(() => promise);
		await vi.waitFor(() => expect(computer.waits).toBe(true));
		computer.answers = [];
		const closed = computer.closing();
		await vi.waitFor(() => expect(computer.answers).toEqual(['waits']));
		resolve(true);
		await closed;
		expect(computer.answers).toEqual(['waits', 'closed']);
	});

	it('goes on asking when one reason follows another at once', async () => {
		const { askBeforeClosing } = await import('./computer.ts');
		const stop = askBeforeClosing(mayClose);
		stop();
		askBeforeClosing(mayClose);
		await vi.waitFor(() => expect(computer.answers).toHaveLength(3));
		expect(computer.waits).toBe(true);
	});
});

describe('in a browser', () => {
	it('leaves files, drops and copied pictures to the page', async () => {
		computer.isApp = false;
		const { copiedPicture, pick, watchDrops, watchOpened } = await import('./computer.ts');
		expect([copiedPicture, pick, watchDrops, watchOpened].filter(Boolean)).toEqual([]);
	});

	it('asks for files with an input that is in the page for as long as it asks', async () => {
		computer.isApp = false;
		const { askForFiles } = await import('./computer.ts');
		const page = new Set<object>();
		const asks: (EventTarget & { accept?: string; files?: File[] })[] = [];
		vi.stubGlobal('document', {
			createElement: () => {
				const input = Object.assign(new EventTarget(), {
					click: () => void asks.push(input),
					remove: () => void page.delete(input),
				});
				return input;
			},
			body: { append: (input: object) => page.add(input) },
		});
		const chosen = askForFiles('.xml,.txt', 'Transcriptions');
		const [ask] = asks;
		expect([page.has(ask), ask.accept]).toEqual([true, '.xml,.txt']);
		const file = new File([], '0012.xml');
		ask.files = [file];
		ask.dispatchEvent(new Event('change'));
		expect(await chosen).toEqual({ files: [file] });
		const given = askForFiles('.xml', 'Transcriptions');
		asks[1].dispatchEvent(new Event('cancel'));
		expect([await given, page.size]).toEqual([null, 0]);
		vi.unstubAllGlobals();
	});
});

describe('in the desktop app', () => {
	const watch = async () => {
		const { watchDrops } = await import('./computer.ts');
		const held: boolean[] = [];
		const dropped: Promise<Dropped>[] = [];
		const stop = watchDrops!('.jpg', {
			onheld: (isHeld) => held.push(isHeld),
			ondropped: (files) => dropped.push(files),
		});
		await vi.waitFor(() => expect(computer.tell).not.toBe(before));
		const tell = (type: string, ...paths: string[]) => computer.tell({ payload: { type, paths } });
		return { held, dropped, stop, tell };
	};
	const before = computer.tell;
	beforeEach(() => (computer.tell = before));

	it('gives a chosen folder in order, and does not look into a hidden one', async () => {
		const { pick } = await import('./computer.ts');
		computer.chosen = '/hem/Brev';
		const chosen = (await pick!('.jpg', true))!;
		expect(computer.asked).toEqual([{ directory: true, recursive: true }]);
		expect(names(chosen)).toEqual([
			['anteckning.txt', 'sida 1.jpg', 'sida 2.jpg', 'sida 10.jpg'],
			'Brev',
		]);
		const paths = chosen.files.map((file) => chosen.paths!.get(file));
		expect(paths.slice(0, 2)).toEqual(['/hem/Brev/anteckning.txt', '/hem/Brev/mapp 2/sida 1.jpg']);
	});

	it('reads nothing of a folder’s files before it is asked for what is in them', async () => {
		const { pick } = await import('./computer.ts');
		// So a person names the folder of a disk, which has a line at its end already.
		disk.set('/hem/', disk.get('/hem/Brev')!);
		computer.chosen = '/hem/';
		const { files } = (await pick!('.jpg', true))!;
		expect(computer.read).toEqual([]);
		// Of one that is not wanted not even its size.
		expect(computer.sized.filter((path) => !path.endsWith('.jpg'))).toEqual(['/hem/']);
		const page = files.find(({ name }) => name === 'sida 2.jpg')!;
		expect([page.type, page.size]).toEqual(['image/jpeg', '/hem/sida 2.jpg'.length]);
		expect(await page.text()).toBe('/hem/sida 2.jpg');
		expect(computer.read).toEqual(['all of /hem/sida 2.jpg']);
	});

	it('gives a file that is gone meanwhile, and says so to whoever reads it', async () => {
		const { pick } = await import('./computer.ts');
		computer.chosen = '/hem/Brev';
		computer.gone.add('/hem/Brev/sida 2.jpg');
		const { files } = (await pick!('.jpg', true))!;
		const page = files.find(({ name }) => name === 'sida 2.jpg')!;
		await expect(page.slice(0, 5).text()).rejects.toMatch('gone');
		await expect(page.arrayBuffer()).rejects.toMatch('gone');
	});

	it('lets a person choose files of the kinds that can be opened, whatever case their names have', async () => {
		const { pick } = await import('./computer.ts');
		computer.chosen = ['/hem/b.jpg', '/hem/a.jpg'];
		expect(names((await pick!('.jpg,.ra-atr,image/jpeg', false))!)).toEqual([
			['a.jpg', 'b.jpg'],
			undefined,
		]);
		const filters = [{ name: expect.any(String), extensions: ['jpg', 'JPG', 'ra-atr', 'RA-ATR'] }];
		expect(computer.asked).toEqual([{ multiple: true, filters }]);
		computer.chosen = null;
		expect(await pick!('.jpg', false)).toBeNull();
	});

	it('has the computer’s dialog say what kind of files are asked for', async () => {
		const { askForFiles } = await import('./computer.ts');
		computer.chosen = ['/hem/b.jpg'];
		expect(names((await askForFiles('.jpg', 'Transcriptions'))!)).toEqual([['b.jpg'], undefined]);
		const filters = [{ name: 'Transcriptions', extensions: ['jpg', 'JPG'] }];
		expect(computer.asked).toEqual([{ multiple: true, filters }]);
	});

	it('gives the picture that was copied, and nothing for a text', async () => {
		const item = (...types: string[]) => ({
			types,
			getType: async (type: string) => new Blob([type], { type }),
		});
		const read = vi.fn(async () => [item('text/html', 'image/png')]);
		vi.stubGlobal('navigator', { clipboard: { read } });
		const { copiedPicture } = await import('./computer.ts');
		const [picture] = await copiedPicture!();
		expect([picture.name, picture.type, await picture.text()]).toEqual([
			'image.png',
			'image/png',
			'image/png',
		]);
		read.mockResolvedValue([item('text/plain')]);
		expect(await copiedPicture!()).toEqual([]);
		vi.unstubAllGlobals();
	});

	it('tells what is held over the window, and gives what is dropped', async () => {
		const { held, dropped, tell } = await watch();
		tell('enter', '/hem/b.jpg', '/hem/a.jpg');
		tell('over');
		expect(held).toEqual([true]);
		tell('drop', '/hem/b.jpg', '/hem/a.jpg');
		expect(held).toEqual([true, false]);
		expect(names(await dropped[0])).toEqual([['a.jpg', 'b.jpg'], undefined]);
		tell('enter', '/hem/Brev');
		tell('leave');
		tell('drop', '/hem/Brev');
		expect(held).toEqual([true, false, true, false, false]);
		expect(await dropped[1]).toMatchObject({ folder: 'Brev', links: ['link.jpg'] });
		// It is not all in that folder.
		tell('drop', '/hem/Brev', '/hem/a.jpg');
		expect((await dropped[2]).folder).toBeUndefined();
	});

	it('takes the volumes that were opened from outside, at the start and while it runs', async () => {
		const { watchOpened } = await import('./computer.ts');
		const opened: Promise<Dropped>[] = [];
		computer.opened = ['/hem/a.jpg'];
		const stop = watchOpened!('.jpg', (files) => void opened.push(files));
		await vi.waitFor(() => expect(opened).toHaveLength(1));
		expect(names(await opened[0])).toEqual([['a.jpg'], undefined]);
		await computer.tellOpened();
		expect(opened).toHaveLength(1);
		computer.opened = ['/hem/b.jpg'];
		await computer.tellOpened();
		expect(names(await opened[1])).toEqual([['b.jpg'], undefined]);

		stop();
		computer.opened = ['/hem/a.jpg'];
		await computer.tellOpened();
		expect(computer.opened).toHaveLength(1);
	});

	it('does not take a link of the page for a file', async () => {
		const { held, dropped, tell } = await watch();
		tell('enter', 'tauri://localhost/viewer?volume=a');
		tell('drop', 'tauri://localhost/viewer?volume=a');
		expect(held).toEqual([false, false]);
		expect(dropped).toEqual([]);
	});

	it('gives a large file whole, which comes from the computer in pieces', async () => {
		const bytes = Uint8Array.from({ length: 2 ** 24 + 5 }, (_, i) => i % 251);
		computer.large.set('/hem/a.jpg', bytes);
		const { dropped, tell } = await watch();
		tell('drop', '/hem/a.jpg');
		const [file] = (await dropped[0]).files;
		expect([file.name, file.type, file.size]).toEqual(['a.jpg', 'image/jpeg', bytes.length]);
		const given = new Uint8Array(await file.arrayBuffer());
		expect(given).toHaveLength(bytes.length);
		expect([9_999_999, 10_000_000, 2 ** 24 + 4].map((at) => given[at] - (at % 251))).toEqual([
			0, 0, 0,
		]);
		const piece = `of ${2 ** 24}`;
		expect(computer.read).toEqual([
			'open /hem/a.jpg',
			`10000000 ${piece}`,
			`${2 ** 24 + 5 - 10_000_000} ${piece}`,
			`0 ${piece}`,
			'close',
		]);
	});

	it('reads only the part of a file that it is asked for', async () => {
		const bytes = Uint8Array.from({ length: 1000 }, (_, i) => i % 251);
		computer.large.set('/hem/a.jpg', bytes);
		const { dropped, tell } = await watch();
		tell('drop', '/hem/a.jpg');
		const [file] = (await dropped[0]).files;
		for (const from of [0, 600]) {
			const part = new Uint8Array(await file.slice(from, from + 4).arrayBuffer());
			expect(part).toEqual(bytes.slice(from, from + 4));
		}
		const once = ['open /hem/a.jpg', '4 of 4', 'close'];
		expect(computer.read).toEqual([...once, ...once]);
	});

	it('does not give less of a file than it was asked for, where that has become shorter', async () => {
		computer.large.set('/hem/a.jpg', new Uint8Array(1000));
		const { dropped, tell } = await watch();
		tell('drop', '/hem/a.jpg');
		const [file] = (await dropped[0]).files;
		computer.large.set('/hem/a.jpg', new Uint8Array(602));
		await expect(file.slice(600, 604).arrayBuffer()).rejects.toThrow('byte 602');
		expect(computer.read).toEqual(['open /hem/a.jpg', '2 of 4', '0 of 2', 'close']);
		// All of it is what is there by now.
		expect((await file.arrayBuffer()).byteLength).toBe(602);
	});

	it('writes a large file in pieces, one after the other', async () => {
		const { saveFile } = await import('./computer.ts');
		const bytes = async () => new Blob([new Uint8Array(2 ** 24 + 5)]);
		expect(await saveFile({ name: 'ny.txt', type: 'text/plain', bytes })).not.toBeNull();
		expect(computer.written).toEqual([2 ** 24, 5, 'whole']);
	});

	it('gives a file up that cannot be written, and says why', async () => {
		computer.isFull = true;
		const { saveFile } = await import('./computer.ts');
		const file = { name: 'ny.txt', type: 'text/plain', bytes: new Uint8Array(1) };
		await expect(saveFile(file)).rejects.toBe('no space left');
		expect(computer.written).toEqual(['given up']);
		expect(computer.said).toEqual([]);
	});

	it('writes a file with nothing in it too', async () => {
		const { saveFile } = await import('./computer.ts');
		await saveFile({ name: 'ny.txt', type: 'text/plain', bytes: new Uint8Array() });
		expect(computer.written).toEqual(['whole']);
	});

	it('says where the file is, unless somebody else does', async () => {
		const { saveFile } = await import('./computer.ts');
		const file = { name: 'ny.txt', type: 'text/plain', bytes: new Uint8Array(1) };
		await saveFile(file, { quietly: true });
		expect(computer.said).toEqual([]);
		await saveFile(file);
		expect(computer.said).toMatchObject([{ description: '/hem/ny.txt' }]);
	});

	it('shows a saved file in its folder when the notice is pressed', async () => {
		const { saveFile } = await import('./computer.ts');
		const file = { name: 'ny.txt', type: 'text/plain', bytes: new Uint8Array(1) };
		const saved = await saveFile(file);
		const [notice] = computer.said as [{ action: { label: string; onClick: () => void } }];
		expect(notice.action).toEqual(saved!.action);
		notice.action.onClick();
		expect(computer.shown).toEqual([7]);
		// It was moved meanwhile.
		computer.isFull = true;
		saved!.action!.onClick();
		await vi.waitFor(() => expect(computer.said.at(-1)).toEqual({ description: 'no such file' }));
	});

	it('makes nothing for a person who gives up naming a place', async () => {
		computer.place = null;
		const { saveFile } = await import('./computer.ts');
		const bytes = vi.fn(async () => new Blob([]));
		expect(await saveFile({ name: 'ny.txt', type: 'text/plain', bytes })).toBeNull();
		expect(bytes).not.toHaveBeenCalled();
		expect(computer.written).toEqual([]);
	});

	it('says why something could not be read, and stops when it is no longer asked', async () => {
		const { dropped, stop, tell } = await watch();
		tell('drop', '/hem/.hemlig/a.jpg');
		await expect(dropped[0]).rejects.toBe('forbidden path: /hem/.hemlig/a.jpg');
		stop();
		await vi.waitFor(() => expect(computer.stopped).toBe(1));
	});
});
