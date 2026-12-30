import { expect, it } from 'vitest';
import { bytesIn } from './shelf.ts';

it('a file counts with its own size, numbers as they lie in memory, and a text by its letters', () => {
	const picture = new Blob([new Uint8Array(5000)]);
	expect(bytesIn({ picture })).toBe('picture'.length + 5000);
	expect(bytesIn([new Float32Array(10), new Int8Array(3)])).toBe(43);
	expect(bytesIn({ text: 'Gud' })).toBe(7);
	expect(bytesIn(undefined) + bytesIn(null) + bytesIn(1)).toBeLessThan(30);
});
