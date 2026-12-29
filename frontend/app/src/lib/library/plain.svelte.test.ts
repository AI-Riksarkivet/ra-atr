import { describe, expect, it } from 'vitest';
import { frozen, plain } from './plain.ts';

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

	it('has what is in a frozen list as it is, in a list that is frozen as well', () => {
		const words = frozen([{ text: 'ett' }]);
		const state = $state({ lines: [{ words }] });
		const [line] = plain(state).lines;
		expect(line.words[0]).toBe(words[0]);
		expect(Object.isFrozen(line.words)).toBe(true);
		expect(structuredClone(line)).toEqual({ words: [{ text: 'ett' }] });
	});
});

describe('frozen', () => {
	it('is a list that the state watches as one thing, and not what is in it', () => {
		const words = [{ text: 'ett' }];
		const watched = $state({ words });
		expect(watched.words[0]).not.toBe(words[0]);
		const state = $state({ words: frozen(words) });
		const [first] = state.words;
		state.words = frozen(state.words);
		expect(state.words[0]).toBe(first);
	});

	it('is of plain data, also where it is made of a state that watches each thing in it', () => {
		const state = $state({ words: [{ text: 'ett', at: { x: 1 } }] });
		const words = frozen(state.words);
		state.words[0].at.x = 2;
		expect(structuredClone(words)).toEqual([{ text: 'ett', at: { x: 1 } }]);
	});
});
