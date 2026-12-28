// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';
import { staysHere } from './still-here.ts';

const { opened } = vi.hoisted(() => ({ opened: { place: '' } }));
vi.mock('#lib/opened.ts', () => ({ opened }));

/** What can have the keyboard, as far as it is asked. */
class Field {
	readonly within: string[];
	constructor(...within: string[]) {
		this.within = within;
	}
	closest(selector: string): Field | null {
		return this.within.some((what) => selector.includes(what)) ? this : null;
	}
}
class Area extends Field {
	constructor() {
		super('textarea');
	}
}
const page = { activeElement: null as Field | null };

beforeEach(() => {
	opened.place = '/';
	page.activeElement = null;
	vi.stubGlobal('document', page);
	vi.stubGlobal('Element', Field);
	vi.stubGlobal('HTMLTextAreaElement', Area);
});

it('a person who waits for what they have opened is still there', () => {
	const isHere = staysHere();
	expect(isHere()).toBe(true);
	page.activeElement = new Field('button');
	expect(isHere()).toBe(true);
});

it('is so too with the keyboard in the field that they asked for it with', () => {
	page.activeElement = new Field('input');
	expect(staysHere()()).toBe(true);
});

it('but not once they are on another page', () => {
	const isHere = staysHere();
	opened.place = '/viewer files-1 2';
	expect(isHere()).toBe(false);
});

it('nor when they write, or have a dialog open', () => {
	const isHere = staysHere();
	for (const what of [new Field('input'), new Field('[role=dialog]'), new Area()]) {
		page.activeElement = what;
		expect(isHere()).toBe(false);
	}
	// It was asked in one whether to go on. It has the keyboard until it is gone.
	page.activeElement = new Field('[role=dialog]', '[data-state=closed]');
	expect(isHere()).toBe(true);
	// They were writing already when they dropped a file on the page.
	page.activeElement = new Area();
	expect(staysHere()()).toBe(false);
});
