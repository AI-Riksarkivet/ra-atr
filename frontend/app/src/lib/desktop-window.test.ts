// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { actAsWindow } from './desktop-window.ts';

const web = vi.hoisted(() => ({ zoomed: [] as number[], kept: new Map<string, string>() }));

vi.mock('@tauri-apps/api/webview', () => ({
	getCurrentWebview: () => ({ setZoom: async (size: number) => void web.zoomed.push(size) }),
}));
vi.mock('./kept.ts', () => ({
	recall: (name: string) => web.kept.get(name) ?? null,
	keep: (name: string, value?: string) =>
		value ? web.kept.set(name, value) : web.kept.delete(name),
}));

class HTMLInputElement extends EventTarget {
	selectionStart: number | null;
	constructor(selectionStart: number | null) {
		super();
		this.selectionStart = selectionStart;
	}
}
class HTMLTextAreaElement extends EventTarget {}

let page: EventTarget;
/** What is chosen on the page: the places of its lines. */
let chosen: { left: number; right: number; top: number; bottom: number }[];

/** Whether the page let the web view do what it does with such an event. */
function gives(type: string, about: object): boolean {
	const event = new Event(type, { cancelable: true });
	for (const [name, value] of Object.entries(about)) Object.defineProperty(event, name, { value });
	return page.dispatchEvent(event);
}
const press = (key: string, held: object = { ctrlKey: true }) => gives('keydown', { key, ...held });
const menuOn = (target: object, clientX = 0, clientY = 0) =>
	gives('contextmenu', { target, clientX, clientY });

function open(): void {
	page = new EventTarget();
	Object.defineProperty(page, 'devicePixelRatio', { configurable: true, get: () => 2 });
	vi.stubGlobal('window', page);
	actAsWindow();
}

beforeEach(() => {
	Object.assign(web, { zoomed: [], kept: new Map() });
	chosen = [];
	vi.stubEnv('DEV', false);
	vi.stubGlobal('navigator', {});
	vi.stubGlobal('HTMLInputElement', HTMLInputElement);
	vi.stubGlobal('HTMLTextAreaElement', HTMLTextAreaElement);
	vi.stubGlobal('getSelection', () => ({
		isCollapsed: chosen.length === 0,
		getRangeAt: () => ({ getClientRects: () => chosen }),
	}));
	open();
});
afterEach(() => {
	vi.unstubAllGlobals();
	vi.unstubAllEnvs();
});

describe('the size of everything in the window', () => {
	it('changes as in a browser, on a Mac by its own key', () => {
		for (const key of ['+', '=', '-']) expect(press(key)).toBe(false);
		expect(press('+', { metaKey: true })).toBe(false);
		expect(press('0')).toBe(false);
		expect(web.zoomed).toEqual([1.1, 1.25, 1.1, 1.25, 1]);
	});

	it('leaves the keys to the page that are pressed alone', () => {
		for (const key of ['+', '-', '0']) expect(press(key, {})).toBe(true);
		expect(web.zoomed).toEqual([]);
	});

	it('has an end both ways', () => {
		for (let i = 0; i < 20; i++) press('+');
		expect(web.zoomed.at(-1)).toBe(3);
		for (let i = 0; i < 20; i++) press('-');
		expect(web.zoomed.at(-1)).toBe(0.5);
	});

	it('is the same when the app is opened again', () => {
		press('+');
		press('+');
		web.zoomed = [];
		open();
		expect(web.zoomed).toEqual([1.25]);
		press('0');
		expect(web.kept.size).toBe(0);
	});

	it('is the usual one where what was kept is none of them', () => {
		web.kept.set('ra-atr-size', '17');
		open();
		expect(web.zoomed).toEqual([]);
	});
});

describe('the web view’s own menu', () => {
	it('does not come over the page, where it could load it again', () => {
		expect(menuOn(new EventTarget())).toBe(false);
		expect(menuOn(new HTMLInputElement(null))).toBe(false);
	});

	it('comes where there is something to paste into', () => {
		expect(menuOn(new HTMLInputElement(0))).toBe(true);
		expect(menuOn(new HTMLTextAreaElement())).toBe(true);
	});

	it('comes on the text that is chosen, and not beside it', () => {
		chosen = [
			{ left: 50, right: 200, top: 10, bottom: 30 },
			{ left: 0, right: 80, top: 30, bottom: 50 },
		];
		expect(menuOn(new EventTarget(), 60, 20)).toBe(true);
		expect(menuOn(new EventTarget(), 60, 40)).toBe(true);
		expect(menuOn(new EventTarget(), 20, 20)).toBe(false);
		expect(menuOn(new EventTarget(), 60, 60)).toBe(false);
	});

	it('stays while the app is worked on', () => {
		vi.stubEnv('DEV', true);
		open();
		expect(menuOn(new EventTarget())).toBe(true);
	});
});

describe('how fine pictures are drawn', () => {
	const fineness = () => (page as unknown as Window).devicePixelRatio;

	it('grows with everything else, which WebKit does not say', () => {
		press('+');
		expect(fineness()).toBe(2.2);
		press('+');
		expect(fineness()).toBe(2.5);
		press('0');
		expect(fineness()).toBe(2);
	});

	it('is left to a web view that says it', () => {
		vi.stubGlobal('navigator', { userAgentData: {} });
		open();
		press('+');
		expect(fineness()).toBe(2);
	});
});
