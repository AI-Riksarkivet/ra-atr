import { beforeEach, describe, expect, it, vi } from 'vitest';

interface Volume {
	kind: string;
	pages: { groups: object[] }[];
}
const { library, reading, engine } = vi.hoisted(() => ({
	library: {
		keeps: true,
		isCopying: false,
		volumes: [] as object[],
		outdated: false,
		isAhead: false,
	},
	reading: { busy: false, progress: { at: 1, of: 1 } },
	engine: { phase: 'ready', progress: { percent: null as number | null } },
}));
const states = vi.hoisted(() => ({ now: {} as Record<string, unknown> }));
vi.mock('#lib/library/library.svelte.ts', () => ({ library: watched(library) }));
vi.mock('#lib/engine/reading.svelte.ts', () => ({ reading: watched(reading) }));
vi.mock('#lib/engine/engine.svelte.ts', () => ({ engine: watched(engine) }));

/** A stand-in whose fields are state, as those of the real one. */
function watched<T extends object>(fields: T): T {
	const state = $state(fields);
	Object.assign(states.now, { [Object.keys(fields)[0]]: state });
	return state;
}

const { atWork } = await import('./at-work.svelte.ts');
const its = states.now as unknown as {
	keeps: {
		keeps: boolean;
		isCopying: boolean;
		volumes: Volume[];
		outdated: boolean;
		isAhead: boolean;
	};
	busy: { busy: boolean; progress: { at: number; of: number } };
	phase: { phase: string; progress: { percent: number | null } };
};
const unread = { groups: [] };
const read = { groups: [{}] };

beforeEach(() => {
	const nothing = { isCopying: false, volumes: [], outdated: false, isAhead: false };
	Object.assign(its.keeps, { keeps: true, ...nothing });
	Object.assign(its.busy, { busy: false, progress: { at: 1, of: 1 } });
	Object.assign(its.phase, { phase: 'ready', progress: { percent: null } });
});

/** A file that is being written until it is said to be done. */
function writeFile() {
	const { promise, resolve, reject } = Promise.withResolvers<string>();
	const work = atWork.writing(() => promise);
	return { work, done: resolve, fail: reject };
}

describe('the app is at work', () => {
	it('while it reads, loads a model, copies pictures or writes a file', async () => {
		expect(atWork.isBusy).toBe(false);
		its.busy.busy = true;
		expect(atWork.isBusy).toBe(true);
		its.busy.busy = false;
		its.phase.phase = 'loading';
		expect(atWork.isBusy).toBe(true);
		its.phase.phase = 'asking';
		expect(atWork.isBusy).toBe(false);
		its.keeps.isCopying = true;
		expect(atWork.isBusy).toBe(true);
		its.keeps.isCopying = false;
		const [one, two] = [writeFile(), writeFile()];
		one.done('one');
		expect(await one.work).toBe('one');
		expect(atWork.isBusy).toBe(true);
		two.fail(new Error('full'));
		await expect(two.work).rejects.toThrow('full');
		expect(atWork.isBusy).toBe(false);
	});
});

describe('how much of it is done', () => {
	it('is told of a reading by the pages that are behind it', () => {
		expect(atWork.share).toBeNull();
		Object.assign(its.busy, { busy: true, progress: { at: 1, of: 8 } });
		expect(atWork.share).toBe(0);
		its.busy.progress = { at: 7, of: 8 };
		expect(atWork.share).toBe(0.75);
		its.busy.busy = false;
		expect(atWork.share).toBeNull();
	});

	it('is not told of a single page', () => {
		Object.assign(its.busy, { busy: true, progress: { at: 1, of: 1 } });
		expect(atWork.share).toBeNull();
	});

	it('is told of what reads while that is loaded, where it can be', () => {
		its.phase.phase = 'loading';
		expect(atWork.share).toBeNull();
		its.phase.progress = { percent: 40 };
		expect(atWork.share).toBe(0.4);
		its.phase.phase = 'ready';
		expect(atWork.share).toBeNull();
	});

	it('stays where it is while a server is asked again in the middle of a reading', () => {
		Object.assign(its.busy, { busy: true, progress: { at: 3, of: 8 } });
		its.phase.phase = 'loading';
		expect(atWork.share).toBe(0.25);
		its.phase.progress = { percent: 40 };
		expect(atWork.share).toBe(0.4);
	});
});

describe('what would be lost if the window were closed', () => {
	it('is nothing while nothing goes on, nor while a model is loaded, which goes on where it was', () => {
		expect(atWork.loss).toBeNull();
		expect(atWork.question()).toBeNull();
		its.phase.phase = 'loading';
		expect(atWork.loss).toBeNull();
	});

	it('is the reading, and says how many pages are left with the one that is read', () => {
		Object.assign(its.busy, { busy: true, progress: { at: 5, of: 38 } });
		expect(atWork.question()).toEqual({
			title: 'Close before all is read?',
			body: '34 pages are not read yet. What has been read is kept, and the rest can be read another time.',
			yes: 'Close anyway',
			destructive: false,
		});
		its.busy.progress = { at: 1, of: 1 };
		expect(atWork.question()?.body).toMatch(/^1 page is/);
	});

	it('is the worst of it', async () => {
		its.busy.busy = true;
		its.keeps.isCopying = true;
		expect(atWork.loss).toBe('copying');
		const file = writeFile();
		expect(atWork.loss).toBe('saving');
		expect(atWork.question()).toMatchObject({ body: 'It is not finished yet.', destructive: true });
		Object.assign(its.keeps, { keeps: false, volumes: [{ kind: 'files', pages: [unread, read] }] });
		expect(atWork.loss).toBe('unkept');
		file.done('');
		await file.work;
	});

	it('is no text where nothing was read, or only the examples have one', () => {
		its.keeps.keeps = false;
		its.keeps.volumes = [
			{ kind: 'examples', pages: [read] },
			{ kind: 'archive', pages: [unread] },
		];
		expect(atWork.loss).toBeNull();
		its.keeps.volumes[1].pages.push(read);
		expect(atWork.loss).toBe('unkept');
		its.keeps.keeps = true;
		expect(atWork.loss).toBeNull();
	});

	it('is what is new in a window that a newer version of the app has taken the shelf from', () => {
		const volumes = [{ kind: 'files', pages: [read] }];
		Object.assign(its.keeps, { keeps: false, outdated: true, volumes });
		expect(atWork.loss).toBeNull();
		its.keeps.isAhead = true;
		expect(atWork.loss).toBe('unkept');
	});
});
