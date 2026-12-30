import { beforeEach, expect, it, vi } from 'vitest';

interface Page {
	id: string;
	volumeId: string;
}
const { said, takenAway, pages, wished, read, locks } = vi.hoisted(() => ({
	said: [] as [
		title: string,
		about: { description: string; action: { onClick(): void }; onDismiss(): void },
	][],
	takenAway: [] as string[],
	pages: new Map<string, Page>(),
	wished: [] as [string[], boolean][],
	read: new Set<string>(),
	locks: { held: [] as { name: string }[] },
}));
vi.mock('@ui-kit/core/toast', () => ({
	toast: Object.assign((...notice: (typeof said)[number]) => void said.push(notice), {
		dismiss: (id: string) => void takenAway.push(id),
	}),
}));
vi.mock('#lib/library/library.svelte.ts', () => ({
	library: {
		page: (id: string) => pages.get(id),
		hasNoPicture: ({ id }: Page) => id === 'A/lost',
		volumeOf: ({ volumeId }: Page) => volumeId,
	},
	titleOf: (volume: string) => `Volume ${volume}`,
}));
vi.mock('#lib/engine/reading.svelte.ts', () => ({
	reading: { unread: (all: Page[]) => all.filter(({ id }) => !read.has(id)) },
}));
vi.mock('#lib/workspace/read.ts', () => ({
	readPages: async (all: Page[], picked = false) => {
		wished.push([all.map(({ id }) => id), picked]);
		return true;
	},
}));

const store = new Map<string, string>();
vi.stubGlobal('localStorage', {
	getItem: (name: string) => store.get(name) ?? null,
	setItem: (name: string, value: string) => void store.set(name, value),
	removeItem: (name: string) => void store.delete(name),
});
vi.stubGlobal('navigator', {
	language: 'en',
	locks: {
		query: async () => locks,
		request: async (name: string, _: object, work: () => Promise<void>) => {
			const lock = { name };
			locks.held.push(lock);
			await work();
			locks.held.splice(locks.held.indexOf(lock), 1);
		},
	},
});

/** The app as it is when it was just opened: what one visit knew is gone, and what it kept is there. */
const visit = async () => {
	vi.resetModules();
	return import('./broken-off.ts');
};
const owed = (id: string, picked = false) => ({ page: pages.get(id) as never, picked });

beforeEach(() => {
	for (const list of [said, takenAway, wished, locks.held]) list.length = 0;
	store.clear();
	read.clear();
	pages.clear();
	for (const id of ['A/1', 'A/2', 'A/3', 'A/lost', 'B/1'])
		pages.set(id, { id, volumeId: id.slice(0, 1) });
});
/** A visit that ends while these were to be read: the browser takes its lock back. */
async function breakOff(...pagesLeft: ReturnType<typeof owed>[]): Promise<void> {
	(await visit()).keepOwed(pagesLeft);
	takenAway.length = 0;
	locks.held.length = 0;
}

it('the next visit offers to go on with what was still to be read, each page as it was asked for', async () => {
	await breakOff(owed('A/1', true), owed('A/2'), owed('A/3'));
	read.add('A/3');
	const next = await visit();
	// A window that has nothing to read forgets nothing of it.
	next.keepOwed([]);
	await next.tellBrokenOff();
	expect(said).toHaveLength(1);
	expect(said[0]![1].description).toBe('Volume A. 2 pages are still to be read.');
	said[0]![1].action.onClick();
	await vi.waitUntil(() => wished.length === 2);
	expect(wished).toEqual([
		[['A/1'], true],
		[['A/2'], false],
	]);
});

it('no volume is named where there are several', async () => {
	await breakOff(owed('A/1'), owed('B/1'));
	await (await visit()).tellBrokenOff();
	expect(said[0]![1].description).toBe('2 pages are still to be read.');
});

it('nothing is offered of a reading that was done, or that the person has stopped', async () => {
	const { keepOwed } = await visit();
	keepOwed([owed('A/1')]);
	keepOwed([]);
	await vi.waitUntil(() => locks.held.length === 0);
	await (await visit()).tellBrokenOff();
	expect(said).toEqual([]);
});

it('nor of one that another window is at', async () => {
	(await visit()).keepOwed([owed('A/1')]);
	await (await visit()).tellBrokenOff();
	expect(said).toEqual([]);
	expect(store.size).toBe(1);
});

it('nor of pages that are not there any more, whose files are lost, or that are read by now', async () => {
	await breakOff(owed('A/1'), owed('A/2'), owed('A/lost'));
	pages.delete('A/1');
	read.add('A/2');
	await (await visit()).tellBrokenOff();
	expect(said).toEqual([]);
	expect(store.size).toBe(0);
});

it('who closes the notice is not asked again', async () => {
	await breakOff(owed('A/1'));
	await (await visit()).tellBrokenOff();
	said[0]![1].onDismiss();
	expect(store.size).toBe(0);
});

it('a new reading takes the notice away, and what is kept is what that one has to read', async () => {
	await breakOff(owed('A/1'));
	const next = await visit();
	await next.tellBrokenOff();
	next.keepOwed([owed('B/1')]);
	expect(takenAway).toEqual(['broken-off']);
	said[0]![1].onDismiss();
	expect([...store.values()].join()).toContain('B/1');
});

it('something else in its place is no list of pages', async () => {
	for (const kept of ['7', '{"picked":3}', '{"others":[null,{}]}', '[]', 'x']) {
		store.set('ra-atr-still-to-read', kept);
		await (await visit()).tellBrokenOff();
	}
	expect(said).toEqual([]);
});
