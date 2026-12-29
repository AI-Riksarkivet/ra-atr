import { ArchiveError, EndpointError, type EndpointProblem } from '@ra-atr/reading';
import { describe, expect, it } from 'vitest';
import { inWords, Refusal } from './refusal.ts';

describe('what a caller is told of an error', () => {
	it('is a refusal’s own words', () => {
		expect(inWords(new Refusal('Say which scan.'))).toBe('Say which scan.');
	});

	it('is what is wrong with the archive, and what was asked for', () => {
		const ask = (problem: ArchiveError['problem']) => inWords(new ArchiveError(problem, 'SE/X/1'));
		expect(ask('unknown')).toContain('"SE/X/1"');
		expect(ask('none')).toContain('"SE/X/1"');
		expect(ask('unclear')).toContain('"SE/X/1" is neither a reference code');
		expect(ask('catalogue')).toContain('an image ID such as A0065848_00010 works');
		expect(ask('pictures')).toContain('picture server');
	});

	it('is what is wrong with the model server, and never where it is', () => {
		const ask = (problem: EndpointProblem) =>
			inWords(new EndpointError(problem, 'http://10.0.0.7:8000'));
		expect(ask('address')).toContain('RA_ATR_MODEL_SERVER');
		expect(ask('key')).toContain('RA_ATR_MODEL_KEY');
		expect(ask('busy')).toContain('too much to do');
		expect(ask('unreachable')).toContain('does not answer');
		const problems = ['address', 'key', 'busy', 'unreachable', 'closed', 'insecure'] as const;
		for (const problem of problems) expect(ask(problem)).not.toContain('10.0.0.7');
		expect(inWords(new EndpointError('answer', 'no text'))).toContain('no text');
	});

	it('is nothing of what nobody foresaw', () => {
		expect(inWords(new TypeError('x is undefined'))).toBeNull();
	});
});
