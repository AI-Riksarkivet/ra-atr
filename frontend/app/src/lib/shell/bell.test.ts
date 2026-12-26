import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Notice } from '#lib/notify.ts';

const computer = vi.hoisted(() => ({
	leave: 'default' as NotificationPermission | null,
	/** What the person answers when the browser asks them. */
	answer: 'granted' as NotificationPermission,
	questions: 0,
	/** What is shown now, by its title. */
	shown: [] as string[],
	/** How often one was taken away. */
	taken: 0,
	changed: (): void => {},
	/** The browser throws when it is to show one. */
	breaks: false,
}));
vi.mock('#lib/notify.ts', () => ({
	mayNotify: () => computer.leave,
	askToNotify: async () => {
		computer.questions++;
		return (computer.leave = computer.answer);
	},
	watchLeave: async (changed: () => void) => void (computer.changed = changed),
	notify: ({ title }: Notice) => {
		if (computer.breaks) throw new TypeError('Illegal constructor');
		computer.shown.push(title);
		return () => {
			computer.taken++;
			computer.shown = computer.shown.filter((one) => one !== title);
		};
	},
}));

const kept = new Map<string, string>();
let page: EventTarget;
let isHere = false;

/** The bell as it is when the app starts. */
async function start() {
	vi.resetModules();
	return (await import('./bell.svelte.ts')).bell;
}
/** One that the person has turned on, with what that showed out of sight again. */
async function on() {
	const bell = await start();
	await bell.turn(true);
	page.dispatchEvent(new Event('focus'));
	computer.shown = [];
	return bell;
}

beforeEach(() => {
	Object.assign(computer, { leave: 'default', answer: 'granted', questions: 0, breaks: false });
	computer.shown = [];
	kept.clear();
	page = new EventTarget();
	isHere = false;
	vi.stubGlobal('localStorage', {
		getItem: (name: string) => kept.get(name) ?? null,
		setItem: (name: string, value: string) => kept.set(name, value),
		removeItem: (name: string) => kept.delete(name),
	});
	vi.stubGlobal('document', { hasFocus: () => isHere });
	vi.stubGlobal('addEventListener', page.addEventListener.bind(page));
	vi.stubGlobal('self', globalThis);
	vi.stubGlobal('parent', globalThis);
});
afterEach(() => {
	vi.unstubAllGlobals();
});

describe('the bell', () => {
	it('is off until somebody turns it on, and says nothing before', async () => {
		const bell = await start();
		expect(bell.isOn).toBe(false);
		expect(bell.mute).toBeNull();
		bell.ring({ title: '8 pages are read' });
		expect(computer.shown).toEqual([]);
		expect(computer.questions).toBe(0);
	});

	it('asks when it is turned on, shows how it tells, and is on from then on', async () => {
		const bell = await start();
		await bell.turn(true);
		expect(computer.questions).toBe(1);
		expect(bell.isOn).toBe(true);
		expect(computer.shown).toEqual(['This is how you hear that the reading is done']);
		expect((await start()).isOn).toBe(true);
	});

	it('asks nobody when it is turned off', async () => {
		await (await start()).turn(false);
		expect(computer.questions).toBe(0);
	});

	it('does not ask again what was answered', async () => {
		computer.leave = 'granted';
		const bell = await start();
		await bell.turn(true);
		expect(computer.questions).toBe(0);
		expect(bell.isOn).toBe(true);
	});

	it('is off again when it is turned off, also the next time', async () => {
		const bell = await on();
		await bell.turn(false);
		expect(bell.isOn).toBe(false);
		expect(computer.shown).toEqual([]);
		bell.ring({ title: '8 pages are read' });
		expect(computer.shown).toEqual([]);
		expect((await start()).isOn).toBe(false);
	});

	it.each(['denied', 'default'] as const)(
		'stays off where the answer is “%s”, and shows nothing',
		async (answer) => {
			computer.answer = answer;
			const bell = await start();
			await bell.turn(true);
			expect(bell.isOn).toBe(false);
			expect(bell.mute).toBe(answer === 'denied' ? 'denied' : null);
			expect(computer.shown).toEqual([]);
			expect(kept.size).toBe(0);
		},
	);

	it('stays off in a browser that breaks when it is to show one', async () => {
		computer.breaks = true;
		const bell = await start();
		await expect(bell.turn(true)).rejects.toThrow('Illegal constructor');
		expect(bell.isOn).toBe(false);
		expect(kept.size).toBe(0);
	});

	it('knows why it cannot ring', async () => {
		computer.leave = null;
		expect((await start()).mute).toBe('barred');
		computer.leave = 'denied';
		expect((await start()).mute).toBe('denied');
		vi.stubGlobal('parent', {});
		expect((await start()).mute).toBe('framed');
		// A page of another site may let it: then nothing is in the way.
		computer.leave = 'granted';
		expect((await start()).mute).toBeNull();
	});

	it('follows what the person changes in the browser’s settings', async () => {
		const bell = await on();
		computer.leave = 'denied';
		computer.changed();
		expect(bell.isOn).toBe(false);
		expect(bell.mute).toBe('denied');
		bell.ring({ title: '8 pages are read' });
		expect(computer.shown).toEqual([]);
		computer.leave = 'granted';
		computer.changed();
		expect(bell.isOn).toBe(true);
	});
});

describe('a bell that is on', () => {
	it('tells whoever is in another window, until they come back', async () => {
		const bell = await on();
		bell.ring({ title: '8 pages are read' });
		expect(computer.shown).toEqual(['8 pages are read']);
		const before = computer.taken;
		page.dispatchEvent(new Event('focus'));
		expect(computer.shown).toEqual([]);
		// It is gone: nothing is left to do for it when they come back another time.
		page.dispatchEvent(new Event('focus'));
		expect(computer.taken - before).toBe(1);
	});

	it('says nothing to whoever is at the window', async () => {
		const bell = await on();
		isHere = true;
		bell.ring({ title: '8 pages are read' });
		expect(computer.shown).toEqual([]);
	});

	it('shows the last that there is to say, and no more', async () => {
		const bell = await on();
		bell.ring({ title: 'The server has not answered' });
		bell.ring({ title: '8 pages are read' });
		expect(computer.shown).toEqual(['8 pages are read']);
	});

	it('takes back what is no longer so', async () => {
		const bell = await on();
		const takeBack = bell.ring({ title: 'The server has not answered' });
		takeBack();
		expect(computer.shown).toEqual([]);
	});

	it('leaves what came after when it takes back what was before', async () => {
		const bell = await on();
		const takeBack = bell.ring({ title: 'The server has not answered' });
		bell.ring({ title: '8 pages are read' });
		takeBack();
		expect(computer.shown).toEqual(['8 pages are read']);
	});
});
