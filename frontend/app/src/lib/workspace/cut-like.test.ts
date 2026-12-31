import { describe, expect, it } from 'vitest';
import { cutLike } from './cut-like.ts';

describe('a word that comes in place of one that was cut', () => {
	const cut = (halves: string, now: string) => {
		const isOneWord = !halves.includes(' ');
		const [first, second] = halves.split(/[- ]/) as [string, string];
		return cutLike(first, first + (isOneWord ? '' : ' ') + second, now, isOneWord)?.join('|');
	};

	it('is cut at the same letter', () => {
		expect(cut('Mom-mouth', 'Monmouth')).toBe('Mon|mouth');
		expect(cut('Mommo-uth', 'Monmouth')).toBe('Monmo|uth');
		expect(cut('Carl-son', 'Karlsson')).toBe('Karls|son');
		expect(cut('CARL-SON', 'carlsson')).toBe('carl|sson');
	});

	it('is cut at the same share of a word that is quite another', () => {
		expect(cut('gam-mal', 'nyköpt')).toBe('nyk|öpt');
		expect(cut('g-ammal', 'ny')).toBe('n|y');
	});

	it('is not cut where there is nothing to cut', () => {
		expect(cut('gam-mal', 'å')).toBeUndefined();
	});

	it('is cut inside a word where there was a mark, and at a blank where there was one', () => {
		expect(cut('till-sammans', 'till sammans')).toBeUndefined();
		expect(cut('Anna Berg', 'Anna Bergh')).toBe('Anna|Bergh');
		expect(cut('Anna Berg', 'Anna Maria Berg')).toBe('Anna|Maria Berg');
		expect(cut('Anna Berg', 'Annaberg')).toBeUndefined();
	});
});
