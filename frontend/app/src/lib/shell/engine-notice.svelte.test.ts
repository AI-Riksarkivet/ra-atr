import { beforeEach, expect, it, vi } from 'vitest';

const stands = vi.hoisted(() => ({ all: {} as Record<string, unknown> }));
/** A stand-in whose fields are state, as those of the real one. */
function watched<T extends object>(name: string, fields: T): T {
	const state = $state(fields);
	stands.all[name] = state;
	return state;
}
vi.mock('#lib/engine/engine.svelte.ts', () => ({
	engine: watched('engine', { told: 'ready', absence: null, failure: null }),
}));
vi.mock('#lib/engine/reading.svelte.ts', () => ({
	reading: Object.assign(watched('reading', { picturesAway: null }), {
		statusOf: ({ status }: { status: string }) => status,
		setbackOf: () => undefined,
	}),
}));
vi.mock('#lib/opened.ts', () => ({ opened: watched('opened', {}) }));
vi.mock('#lib/library/library.svelte.ts', () => ({
	library: { volumeOf: () => (stands.all.opened as { volume?: object }).volume },
}));

const { engineNotice } = await import('./engine-notice.svelte.ts');
const { engine, reading, opened } = stands.all as unknown as {
	engine: { told: string; absence: object | null; failure: object | null };
	reading: { picturesAway: object | null };
	opened: {
		volume?: { kind: string };
		page?: { groups: object[]; lines?: object[]; status: string };
	};
};
const [files, archive] = [{ kind: 'files' }, { kind: 'archive' }];
const withText = { groups: [{}], status: 'read' };
const without = { groups: [], status: 'waiting' };

beforeEach(() => {
	Object.assign(engine, { told: 'ready', absence: null, failure: null });
	reading.picturesAway = null;
	Object.assign(opened, { volume: files, page: undefined });
});

/** What reads is no longer well, in one of the ways in which there is something to say of it. */
const WAYS = {
	loading: () => Object.assign(engine, { told: 'loading' }),
	asking: () => Object.assign(engine, { told: 'asking' }),
	away: () => Object.assign(engine, { told: 'away', absence: {} }),
	failed: () => Object.assign(engine, { told: 'failed', failure: { detail: 'odd' } }),
};

it.each(Object.entries(WAYS))('is beside the pages of a volume while it is %s', (_, begin) => {
	expect([engineNotice.isShown, engineNotice.isOfPictures]).toEqual([false, false]);
	begin();
	expect([engineNotice.isShown, engineNotice.isOfPictures]).toEqual([true, false]);
	opened.page = withText;
	expect(engineNotice.isShown).toBe(true);
	opened.volume = undefined;
	expect(engineNotice.isShown).toBe(false);
});

it('tells of the archive’s pictures beside the pages that wait for them', () => {
	reading.picturesAway = {};
	expect(engineNotice.isShown).toBe(false);
	opened.volume = archive;
	expect([engineNotice.isShown, engineNotice.isOfPictures]).toEqual([true, true]);
	// Without what reads the pictures are of no use.
	WAYS.away();
	expect([engineNotice.isShown, engineNotice.isOfPictures]).toEqual([true, false]);
});

it('leaves it to a page that waits for its text to say so in the place of that', () => {
	opened.volume = archive;
	opened.page = without;
	for (const begin of Object.values(WAYS)) {
		begin();
		expect(engineNotice.isShown).toBe(false);
	}
	Object.assign(engine, { told: 'ready' });
	reading.picturesAway = {};
	expect(engineNotice.isShown).toBe(false);
	// A page that nobody has asked for waits for nothing, and says nothing.
	opened.page = { groups: [], lines: [], status: 'unread' };
	expect(engineNotice.isShown).toBe(true);
});

it('stays closed for as long as it is about the same, and is there the next time', () => {
	WAYS.away();
	engineNotice.close();
	expect(engineNotice.isShown).toBe(false);
	opened.page = withText;
	expect(engineNotice.isShown).toBe(false);
	opened.volume = undefined;
	expect(engineNotice.isShown).toBe(false);
	opened.volume = files;
	expect(engineNotice.isShown).toBe(false);
	engine.absence = {};
	expect(engineNotice.isShown).toBe(true);
	engineNotice.close();
	WAYS.failed();
	expect(engineNotice.isShown).toBe(true);
});
