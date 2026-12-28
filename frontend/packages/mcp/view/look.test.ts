// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Look } from './look.svelte.ts';

afterEach(() => vi.unstubAllGlobals());

describe('how the marks look', () => {
	it('is kept from one time to the next', () => {
		const held = new Map<string, string>();
		vi.stubGlobal('localStorage', {
			getItem: (key: string) => held.get(key) ?? null,
			setItem: (key: string, value: string) => held.set(key, value),
		});
		const look = new Look();
		expect([look.marks, look.own, look.look.areas.colour]).toEqual([
			['regions', 'lines'],
			[],
			null,
		]);
		look.marks = ['words', 'attention'];
		look.own = ['#123456'];
		look.look = { ...look.look, areas: { ...look.look.areas, colour: '#abcdef' } };
		const next = new Look();
		expect([next.marks, next.own, next.look]).toEqual([
			['words', 'attention'],
			['#123456'],
			look.look,
		]);
		expect(next.look.areas.colour).toBe('#abcdef');
	});

	it('is not kept where it is lent for what the chat’s model shows', () => {
		const setItem = vi.fn<(key: string, value: string) => void>();
		vi.stubGlobal('localStorage', { getItem: () => null, setItem });
		const look = new Look();
		look.lend({ marks: ['words'] });
		expect(look.marks).toEqual(['words']);
		expect(setItem).not.toHaveBeenCalled();
	});

	it('holds until the app is closed, where a chat gives it no storage', () => {
		const refuse = () => {
			throw new DOMException('The document is sandboxed', 'SecurityError');
		};
		vi.stubGlobal('localStorage', { getItem: refuse, setItem: refuse });
		const look = new Look();
		look.marks = ['words'];
		expect(look.marks).toEqual(['words']);
		expect(new Look().marks).toEqual(['regions', 'lines']);
	});
});
