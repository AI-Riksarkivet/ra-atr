import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

interface Pressed {
	actionId: string;
	notification: { id: number } | null;
}
const computer = vi.hoisted(() => ({
	isApp: false,
	/** What the desktop app was asked for, in this order. */
	asked: [] as unknown[],
	press: (_event: Pressed): void => {},
}));
vi.mock('$app/paths', () => ({ asset: (name: string) => `/ra-atr/${name}` }));
vi.mock('@tauri-apps/api/core', () => ({ isTauri: () => computer.isApp }));
vi.mock('@tauri-apps/plugin-notification', () => ({
	onAction: async (press: typeof computer.press) => {
		await settled();
		computer.asked.push('listen');
		computer.press = press;
	},
	sendNotification: (notice: object) => void computer.asked.push(notice),
	removeActive: async (ids: object[]) => void computer.asked.push({ gone: ids }),
}));
vi.mock('@tauri-apps/api/window', () => ({
	ProgressBarStatus: { None: 'none', Normal: 'normal', Paused: 'paused' },
	getCurrentWindow: () => ({
		setProgressBar: async (progress: object) => void computer.asked.push(progress),
	}),
}));

const settled = () => new Promise((done) => setTimeout(done));

/** A notification as a browser shows it. */
class Shown extends EventTarget {
	static permission: NotificationPermission = 'granted';
	static all: Shown[] = [];
	isClosed = false;
	constructor(
		readonly title: string,
		readonly about: NotificationOptions,
	) {
		super();
		Shown.all.push(this);
	}
	close(): void {
		this.isClosed = true;
	}
}

/** The module as it starts in the desktop app or in a browser. */
async function start({ isApp }: { isApp: boolean }) {
	vi.resetModules();
	computer.isApp = isApp;
	return import('./notify.ts');
}

beforeEach(() => {
	computer.asked = [];
	Shown.all = [];
	Shown.permission = 'granted';
	vi.stubGlobal('isSecureContext', true);
	vi.stubGlobal('Notification', Shown);
});
afterEach(() => {
	vi.unstubAllGlobals();
});

describe('in a browser', () => {
	it('a notification has the lion, and a press on it brings the window forward first', async () => {
		const { notify } = await start({ isApp: false });
		const told: string[] = [];
		vi.stubGlobal('window', { focus: () => told.push('window') });
		notify({ title: '8 pages are read', body: 'Letters', onpress: () => told.push('volume') });
		const [shown] = Shown.all;
		expect(shown.title).toBe('8 pages are read');
		expect(shown.about).toEqual({ body: 'Letters', icon: '/ra-atr/icon.png' });
		expect(told).toEqual([]);
		shown.dispatchEvent(new Event('click'));
		expect(told).toEqual(['window', 'volume']);
	});

	it('one that leads nowhere brings the window forward', async () => {
		const { notify } = await start({ isApp: false });
		const focus = vi.fn();
		vi.stubGlobal('window', { focus });
		notify({ title: 'The reading has stopped' });
		Shown.all[0].dispatchEvent(new Event('click'));
		expect(focus).toHaveBeenCalledOnce();
	});

	it('one is taken away again by what showing it has returned', async () => {
		const { notify } = await start({ isApp: false });
		const [first] = [notify({ title: 'one' }), notify({ title: 'two' })];
		first();
		expect(Shown.all.map(({ isClosed }) => isClosed)).toEqual([true, false]);
	});

	it('it is the browser that says whether they may be shown', async () => {
		const { mayNotify } = await start({ isApp: false });
		for (const permission of ['default', 'granted', 'denied'] as const) {
			Shown.permission = permission;
			expect(mayNotify()).toBe(permission);
		}
	});

	it('there are none where it has none, or the page did not come over a safe connection', async () => {
		const { mayNotify } = await start({ isApp: false });
		vi.stubGlobal('isSecureContext', false);
		expect(mayNotify()).toBeNull();
		vi.stubGlobal('isSecureContext', true);
		Reflect.deleteProperty(globalThis, 'Notification');
		expect(mayNotify()).toBeNull();
	});

	it('a change of mind in its settings is told', async () => {
		const { watchLeave } = await start({ isApp: false });
		const leave = new EventTarget();
		const query = vi.fn(async () => leave);
		vi.stubGlobal('navigator', { permissions: { query } });
		const onchange = vi.fn();
		await watchLeave(onchange);
		expect(query).toHaveBeenCalledWith({ name: 'notifications' });
		expect(onchange).not.toHaveBeenCalled();
		leave.dispatchEvent(new Event('change'));
		expect(onchange).toHaveBeenCalledOnce();
	});

	it.each([
		['has no way to ask', {}],
		[
			'does not know what it is asked',
			{ permissions: { query: () => Promise.reject(new TypeError()) } },
		],
	])('one that %s is left in peace', async (_, browser) => {
		const { watchLeave } = await start({ isApp: false });
		vi.stubGlobal('navigator', browser);
		await expect(watchLeave(() => {})).resolves.toBeUndefined();
	});

	it('nothing is shown on its icon, which is not the app’s', async () => {
		const { showProgress } = await start({ isApp: false });
		expect(showProgress).toBeUndefined();
	});
});

describe('in the desktop app', () => {
	it('notifications may be shown without a question', async () => {
		Shown.permission = 'default';
		const { mayNotify } = await start({ isApp: true });
		expect(mayNotify()).toBe('granted');
	});

	it('it listens for a press before the first is shown, and once for all of them', async () => {
		const { notify } = await start({ isApp: true });
		notify({ title: 'one', body: 'Letters' });
		notify({ title: 'two' });
		await settled();
		await settled();
		expect(computer.asked).toEqual([
			'listen',
			{ id: 1, title: 'one', body: 'Letters' },
			{ id: 2, title: 'two', body: undefined },
		]);
		expect(Shown.all).toEqual([]);
	});

	it('a press leads to where that notification leads, and to no other', async () => {
		const { notify } = await start({ isApp: true });
		const told: string[] = [];
		notify({ title: 'one', onpress: () => told.push('one') });
		notify({ title: 'two', onpress: () => told.push('two') });
		notify({ title: 'three' });
		await settled();
		await settled();
		computer.press({ actionId: 'tap', notification: { id: 2 } });
		expect(told).toEqual(['two']);
		computer.press({ actionId: 'tap', notification: { id: 1 } });
		expect(told).toEqual(['two', 'one']);
		// One that leads nowhere, and presses that the computer does not say more of.
		computer.press({ actionId: 'tap', notification: { id: 3 } });
		computer.press({ actionId: 'tap', notification: { id: 4 } });
		computer.press({ actionId: 'tap', notification: null });
		expect(told).toEqual(['two', 'one']);
	});

	it('one that is taken away before it could be shown is shown first', async () => {
		const { notify } = await start({ isApp: true });
		notify({ title: 'one' })();
		await settled();
		await settled();
		expect(computer.asked.slice(1)).toEqual([
			{ id: 1, title: 'one', body: undefined },
			{ gone: [{ id: 1 }] },
		]);
	});

	it('its icon shows how far it is, whether it waits, and nothing when it is done', async () => {
		const { showProgress } = await start({ isApp: true });
		await showProgress!(0.376, false);
		await showProgress!(0.5, true);
		await showProgress!(null, false);
		expect(computer.asked).toEqual([
			{ status: 'normal', progress: 38 },
			{ status: 'paused', progress: 50 },
			{ status: 'none' },
		]);
	});
});
