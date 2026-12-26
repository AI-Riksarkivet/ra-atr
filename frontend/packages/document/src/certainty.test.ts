import { describe, expect, it } from 'vitest';
import { certaintyOf, certaintyOver } from './certainty.ts';
import type { Line } from './page.ts';

const line = (about: Partial<Line>): Line => ({
	id: 1,
	bbox: { x: 0, y: 0, w: 0, h: 0, confidence: 1 },
	text: 'Anno 1684',
	confidence: 0.9,
	complete: true,
	...about,
});

describe('how sure a line is', () => {
	it('is what the model said, in percent', () => {
		expect(certaintyOf(line({ confidence: 0.62 }))).toBeCloseTo(62);
	});

	it('is complete where a person has seen the line', () => {
		expect(certaintyOf(line({ confidence: 0.2, edited: true }))).toBe(100);
		expect(certaintyOf(line({ confidence: 0.2, checked: true }))).toBe(100);
	});

	it('is not known where the model does not say, or has not read', () => {
		expect(certaintyOf(line({ confidence: 0 }))).toBeNull();
		expect(certaintyOf(line({ complete: false }))).toBeNull();
	});
});

describe('how sure several lines are', () => {
	it('counts by their words', () => {
		const long = line({ text: 'Adolph Månsson Kest', confidence: 0.9 });
		const short = line({ text: 'A.', confidence: 0.5 });
		expect(certaintyOver([long, short])).toBeCloseTo(80);
		const empty = line({ text: '', confidence: 0.1 });
		expect(certaintyOver([long, line({ complete: false }), empty])).toBe(90);
		expect(certaintyOver([])).toBeNull();
	});

	it('is not known while it is not known for one of them', () => {
		expect(certaintyOver([line({ edited: true }), line({ confidence: 0 })])).toBeNull();
	});
});
