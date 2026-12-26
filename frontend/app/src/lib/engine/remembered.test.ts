import { beforeEach, describe, expect, it, vi } from 'vitest';
import { keyFor, remembered } from './remembered.ts';

function storage(): { kept: Map<string, string>; as: object } {
	const kept = new Map<string, string>();
	const as = {
		getItem: (name: string) => kept.get(name) ?? null,
		setItem: (name: string, value: string) => kept.set(name, value),
		removeItem: (name: string) => kept.delete(name),
	};
	return { kept, as };
}

let always: Map<string, string>;
let thisVisit: Map<string, string>;
beforeEach(() => {
	const [local, session] = [storage(), storage()];
	[always, thisVisit] = [local.kept, session.kept];
	vi.stubGlobal('localStorage', local.as);
	vi.stubGlobal('sessionStorage', session.as);
	return () => vi.unstubAllGlobals();
});

const A = { address: 'https://a.example', name: 'reader', model: 'reader', key: 'secret' };

it('calls the model of the last visit as the server that has it does', () => {
	remembered.connection = { ...A, name: '', model: 'diffu-nemotron-parse-htr' };
	expect(remembered.connection).toMatchObject({ name: 'Swemotron-HTR' });
});

describe('what a model on a server is asked', () => {
	it('is there again by the name of the model, until it is taken back', () => {
		expect(remembered.wordsFor('qwen')).toBeUndefined();
		remembered.keepWords('qwen', 'Läs sidan.');
		remembered.keepWords('reader', null);
		// The picture alone is something to ask, too.
		remembered.keepWords('light', '');
		const all = ['qwen', 'reader', 'light', 'other', 'toString', '__proto__'];
		expect(all.map((name) => remembered.wordsFor(name))).toEqual([
			'Läs sidan.',
			null,
			'',
			undefined,
			undefined,
			undefined,
		]);
		for (const name of all) remembered.keepWords(name, undefined);
		expect(always.size).toBe(0);
	});

	it.each(['3', '"x"', 'null', '{', '{"qwen":7}'])(
		'is not known where something else was kept: %s',
		(kept) => {
			always.set('ra-atr-prompts', kept);
			expect(remembered.wordsFor('qwen')).toBeUndefined();
			remembered.keepWords('qwen', 'Läs.');
			expect(remembered.wordsFor('qwen')).toBe('Läs.');
		},
	);
});

describe('the key of a server', () => {
	it('is there again with its address, and kept for the visit only', () => {
		remembered.connection = A;
		expect(remembered.connection).toEqual(A);
		expect([...always.values()].join()).not.toContain('secret');
	});

	it('is not given to a server that another window has connected meanwhile', () => {
		remembered.connection = A;
		const others = [...thisVisit];
		remembered.connection = { ...A, address: 'https://b.example', key: undefined };
		expect(thisVisit.size).toBe(0);
		for (const [name, value] of others) thisVisit.set(name, value);
		expect(remembered.connection).toMatchObject({ address: 'https://b.example', key: undefined });
	});

	it.each(['secret', '12345'])('is forgotten where it was kept without its address: %s', (key) => {
		remembered.connection = A;
		for (const name of thisVisit.keys()) thisVisit.set(name, key);
		expect(remembered.connection).toEqual({ ...A, key: undefined });
	});
});

describe('keyFor', () => {
	it.each(['https://a.example', 'https://a.example/v1/', ' https://a.example/other '])(
		'gives the key for an address of its server: %s',
		(typed) => expect(keyFor(typed, A)).toBe('secret'),
	);

	it.each([
		'https://b.example',
		'https://a.example.b.example',
		'https://a.example:8000',
		'http://a.example',
		'a.example',
		'',
	])('gives none for another: %j', (typed) => expect(keyFor(typed, A)).toBe(''));

	it('gives none where there is none', () => {
		expect(keyFor('https://a.example', null)).toBe('');
		expect(keyFor('https://a.example', { ...A, key: undefined })).toBe('');
		expect(keyFor('', { ...A, address: '' })).toBe('');
	});
});
