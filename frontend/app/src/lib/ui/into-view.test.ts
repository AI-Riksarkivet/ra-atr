import { describe, expect, it } from 'vitest';
import { wayTo } from './into-view.ts';

describe('wayTo', () => {
	it('stays where all of it is in view', () => {
		expect(wayTo(10, 20, 0, 100)).toBe(0);
		expect(wayTo(0, 100, 0, 100)).toBe(0);
	});

	it('goes no further than it has to', () => {
		expect(wayTo(-15, 5, 0, 100)).toBe(-15);
		expect(wayTo(90, 130, 0, 100)).toBe(30);
	});

	it('shows the beginning of what is larger than the list', () => {
		expect(wayTo(50, 250, 0, 100)).toBe(50);
		expect(wayTo(-250, -50, 0, 100)).toBe(-250);
	});

	it('leaves what fills the list where a person moved it to', () => {
		expect(wayTo(-50, 250, 0, 100)).toBe(0);
	});
});
