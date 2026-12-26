import { afterEach, describe, expect, it, vi } from 'vitest';
import { keep, recall, recallJson } from './kept.ts';

afterEach(() => vi.unstubAllGlobals());

function storage(): Map<string, string> {
	const kept = new Map<string, string>();
	vi.stubGlobal('localStorage', {
		getItem: (name: string) => kept.get(name) ?? null,
		setItem: (name: string, value: string) => kept.set(name, value),
		removeItem: (name: string) => kept.delete(name),
	});
	return kept;
}

describe('what the browser keeps', () => {
	it('is there again, and gone when it is let go of', () => {
		const kept = storage();
		keep('a', 'one');
		expect(recall('a')).toBe('one');
		keep('a', undefined);
		expect(kept.size).toBe(0);
		expect(recall('a')).toBeNull();
	});

	it('is nothing where it is not the JSON that it should be', () => {
		storage();
		keep('a', '{"b":1}');
		expect(recallJson('a')).toEqual({ b: 1 });
		keep('a', '{"b"');
		expect(recallJson('a')).toBeNull();
		expect(recallJson('c')).toBeNull();
	});

	it('is looked for where it was kept', () => {
		const visit = new Map([['a', '{"b":2}']]);
		storage();
		keep('a', '{"b":1}');
		const where = () => ({ getItem: (name: string) => visit.get(name) ?? null }) as Storage;
		expect(recallJson('a', where)).toEqual({ b: 2 });
	});

	it('is nothing, without a fault, where storage is turned off', () => {
		const refuse = () => {
			throw new DOMException('Access is denied for this document.', 'SecurityError');
		};
		vi.stubGlobal('localStorage', { getItem: refuse, setItem: refuse, removeItem: refuse });
		keep('a', 'one');
		expect(recall('a')).toBeNull();
		expect(recallJson('a')).toBeNull();
	});
});
