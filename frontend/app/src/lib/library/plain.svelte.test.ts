import { describe, expect, it } from 'vitest';
import { plain } from './plain.ts';

describe('plain', () => {
	it('gives a copy that what is changed later does not reach', () => {
		const page = { name: 'a', lines: [{ id: 0, words: [{ text: 'ett' }] }], failure: undefined };
		const copy = plain(page);
		expect(copy).toEqual(page);
		page.lines[0].words[0].text = 'två';
		page.lines.push({ id: 1, words: [] });
		expect(copy.lines).toEqual([{ id: 0, words: [{ text: 'ett' }] }]);
	});

	it('leaves the lists of places as they are: nothing changes them, and copying them takes long', () => {
		const at = Float32Array.of(1, 2, 3);
		expect(plain({ looked: { at } }).looked.at).toBe(at);
	});

	it('is made of what the browser can keep, out of a state of the interface', () => {
		const state = $state({ lines: [{ text: 'ett' }] });
		expect(() => structuredClone(state)).toThrow();
		expect(structuredClone(plain(state))).toEqual({ lines: [{ text: 'ett' }] });
	});
});
