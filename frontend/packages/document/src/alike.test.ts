import { expect, it } from 'vitest';
import { canBeAlike, likenesses } from './alike.ts';

/** Which of the words are like the one that is searched for. */
const like = (word: string, others: string): string[] =>
	others.split(' ').filter(likenesses(word)[0]!);

it('is a word with a letter changed, added or left out', () => {
	expect(like('zink', 'zink zinc zing sink zik zinck zirk zinks stink zoll')).toEqual([
		'zink',
		'zinc',
		'zing',
		'sink',
		'zik',
		'zinck',
		'zirk',
		'zinks',
	]);
	expect(like('hummer', 'hunmer hummar humme rummet hammare')).toEqual([
		'hunmer',
		'hummar',
		'humme',
	]);
});

it('may differ by two letters where it is long, and by none where it is short', () => {
	expect(like('trumpetare', 'trumpetare tnimpetare trumpeter tnimpetave')).toEqual([
		'trumpetare',
		'tnimpetare',
		'trumpeter',
	]);
	expect(like('skatten', 'skotten skottan')).toEqual(['skotten']);
	expect(like('brevlåda', 'brevlada bravlada bravlado')).toEqual(['brevlada', 'bravlada']);
	expect(like('och', 'och ock ach')).toEqual(['och']);
	expect([canBeAlike('och'), canBeAlike('1688'), canBeAlike('och zink')]).toEqual([
		false,
		false,
		true,
	]);
});

it('is compared in no spelling of its own', () => {
	expect(like('kvarn', 'qwarn quarn qwarm qwann')).toEqual(['qwarn', 'quarn', 'qwarm', 'qwann']);
	expect(like('hjälm', 'hielm hiälu')).toEqual(['hielm', 'hiälu']);
});

it('is asked of each word of a passage', () => {
	expect(likenesses('Carl 12 Zink')).toHaveLength(2);
	expect(likenesses('12')).toEqual([]);
});
