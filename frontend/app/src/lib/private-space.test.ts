import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { keepSignature, signed } from './private-space.ts';

const SPACE = 'https://someone-trial.static.hf.space';

/** A stylesheet of a page, which knows the others of it. */
class Sheet extends EventTarget {
	href = `${SPACE}/_app/0.css`;
	readonly #all: Sheet[];
	constructor(all: Sheet[]) {
		super();
		this.#all = all;
	}
	cloneNode = () => new Sheet(this.#all);
	after = (next: Sheet) => this.#all.splice(this.#all.indexOf(this) + 1, 0, next);
}

/** A browser that shows the app at this address, as far as the signature is concerned. */
function openAt(address: string, { framed = true } = {}) {
	const here = { href: address, origin: new URL(address).origin };
	const go = (_state: unknown, _unused: string, to?: string | URL | null) => {
		if (to) here.href = new URL(to, here.href).href;
	};
	const workers: string[] = [];
	const sheets: Sheet[] = [];
	sheets.push(new Sheet(sheets));
	vi.stubGlobal('location', here);
	vi.stubGlobal('history', { pushState: go, replaceState: go });
	vi.stubGlobal(
		'Worker',
		class {
			constructor(script: string | URL) {
				workers.push(String(script));
			}
		},
	);
	vi.stubGlobal('document', { querySelectorAll: () => [...sheets] });
	vi.stubGlobal('self', globalThis);
	vi.stubGlobal('parent', framed ? {} : globalThis);
	return { here, workers, sheets, kept: keepSignature() };
}

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('in a private Space, inside the page of the Hub', () => {
	let space: ReturnType<typeof openAt>;
	beforeEach(() => {
		space = openAt(`${SPACE}/?__sign=abc.d_e-f`);
	});

	it('keeps the signature in the address wherever a person goes', () => {
		history.pushState({}, '', new URL(`${SPACE}/viewer?volume=A0068523`));
		expect(space.here.href).toBe(`${SPACE}/viewer?volume=A0068523&__sign=abc.d_e-f`);
		history.replaceState({}, '', '/viewer?volume=A0068523&page=7');
		expect(space.here.href).toBe(`${SPACE}/viewer?volume=A0068523&page=7&__sign=abc.d_e-f`);
	});

	it('leaves the address alone where only what is kept with it changes', () => {
		history.replaceState({ at: 3 }, '');
		expect(space.here.href).toBe(`${SPACE}/?__sign=abc.d_e-f`);
	});

	it('gives it to workers, also after the person went on', () => {
		history.pushState({}, '', '/viewer');
		new Worker(new URL(`${SPACE}/_app/reader.worker.js`), { type: 'module' });
		new Worker('/pdf/6.5.438/pdf.worker.min.mjs');
		expect(space.workers).toEqual([
			`${SPACE}/_app/reader.worker.js?__sign=abc.d_e-f`,
			`${SPACE}/pdf/6.5.438/pdf.worker.min.mjs?__sign=abc.d_e-f`,
		]);
	});

	it.each(['load', 'error'])(
		'waits for a stylesheet with it, which asks for the fonts: %s',
		async (over) => {
			expect(space.sheets.map(({ href }) => href)).toEqual([
				`${SPACE}/_app/0.css`,
				`${SPACE}/_app/0.css?__sign=abc.d_e-f`,
			]);
			const drawn = vi.fn();
			void space.kept.then(drawn);
			await Promise.resolve();
			expect(drawn).not.toHaveBeenCalled();
			space.sheets[1]!.dispatchEvent(new Event(over));
			await expect(space.kept).resolves.toBeUndefined();
		},
	);

	it.each([
		'https://huggingface.co/a/model/resolve/main/encoder.onnx',
		// Begins like the app's own.
		`${SPACE}.example.com/file`,
		`blob:${SPACE}/0b4f`,
	])('tells nobody else: %s', (address) => {
		expect(signed(address)).toBe(address);
		new Worker(address);
		expect(space.workers).toEqual([address]);
	});
});

it('leaves the way to a window of its own as it is where there is no signature', () => {
	openAt(`${SPACE}/viewer?volume=A0068523`);
	expect(signed('/')).toBe(`${SPACE}/`);
});

it.each([
	['without a signature', `${SPACE}/`, true],
	['in a window of its own, where the cookie does', `${SPACE}/?__sign=abc`, false],
])('changes nothing %s', async (_where, address, framed) => {
	const { here, workers, sheets, kept } = openAt(address, { framed });
	await kept;
	new Worker(`${SPACE}/_app/reader.worker.js`);
	expect(workers).toEqual([`${SPACE}/_app/reader.worker.js`]);
	expect(sheets.map(({ href }) => href)).toEqual([`${SPACE}/_app/0.css`]);
	history.pushState({}, '', '/viewer');
	expect(here.href).toBe(`${SPACE}/viewer`);
});
