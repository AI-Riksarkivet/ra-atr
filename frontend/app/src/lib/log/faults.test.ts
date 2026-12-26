import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nameOf, watchFaults, watchPromises } from './faults.ts';
import { faultOf, onNote, type Note } from './note.ts';

const heard: Note[] = [];
let stop: () => void;
/** What the window or the worker tells of. */
let scope: EventTarget;

beforeEach(() => {
	heard.length = 0;
	stop = onNote((noted) => heard.push(noted));
	scope = new EventTarget();
	vi.stubGlobal('addEventListener', scope.addEventListener.bind(scope));
	vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
	stop();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

const tell = (type: string, what: object) =>
	scope.dispatchEvent(Object.assign(new Event(type), what));

describe('an error that nobody has caught', () => {
	it.each([
		['Failed to fetch dynamically imported module: https://a.example/_app/x.js', 'app.part'],
		['error loading dynamically imported module: https://a.example/_app/x.js', 'app.part'],
		['Importing a module script failed.', 'app.part'],
		['Unable to preload CSS for /_app/x.css', 'app.part'],
		['x is undefined', 'app.fault'],
		['ResizeObserver loop completed with undelivered notifications.', null],
		['Script error.', null],
		['A script error stood here', 'app.fault'],
	])('%s: %s', (message, name) => {
		expect(nameOf({ type: 'Error', message })).toBe(name);
	});

	it('is none of the app’s where something was given up, or in an extension of the browser', () => {
		expect(nameOf(faultOf(new DOMException('Aborted', 'AbortError')))).toBeNull();
		const stack = 'at f (chrome-extension://abc/x.js:1:2)';
		expect(nameOf({ type: 'TypeError', message: 'x is undefined', stack })).toBeNull();
	});

	it('is noted in the page, thrown or in a promise', () => {
		watchFaults();
		tell('error', { error: new TypeError('x is undefined'), message: 'Uncaught' });
		tell('error', { error: null, message: 'Something' });
		tell('unhandledrejection', { reason: new Error('no answer') });
		tell('unhandledrejection', { reason: new DOMException('Aborted', 'AbortError') });
		expect(heard.map(({ level, name, fault }) => [level, name, fault?.message])).toEqual([
			['error', 'app.fault', 'x is undefined'],
			['error', 'app.fault', 'Something'],
			['error', 'app.fault', 'no answer'],
		]);
	});

	it('is noted by a worker itself where it is in a promise: of what is thrown the page is told', () => {
		watchPromises();
		tell('error', { error: new Error('thrown'), message: 'thrown' });
		tell('unhandledrejection', { reason: new Error('in a promise') });
		expect(heard.map(({ fault }) => fault?.message)).toEqual(['in a promise']);
	});
});
