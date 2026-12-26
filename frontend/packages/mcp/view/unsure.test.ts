import { expect, it } from 'vitest';
import { unsureIn } from './unsure.ts';

/** A line whose words the model was as sure of as this says. */
const read = (...certainties: (number | undefined)[]) => ({
	words: certainties.map((certainty) => ({
		text: 'och',
		bbox: { x: 0, y: 0, w: 0, h: 0 },
		certainty,
	})),
});

it('counts the words that the model was not sure of', () => {
	expect(unsureIn([read(0.2, 0.7), read(0.69), {}])).toEqual({ some: 2, all: 3 });
	expect(unsureIn([{}, read(undefined)])).toBeNull();
	expect(unsureIn([])).toBeNull();
});
