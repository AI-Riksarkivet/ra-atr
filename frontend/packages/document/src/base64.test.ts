import { afterEach, describe, expect, it, vi } from 'vitest';
import { fromBase64, toBase64 } from './base64.ts';

const bytes = Uint8Array.from({ length: 100_000 }, (_, i) => (i * 7) % 256);
const text = Buffer.from(bytes).toString('base64');

describe('base64', () => {
	const [to, from] = [Uint8Array.prototype.toBase64, Uint8Array.fromBase64];
	afterEach(() => {
		Uint8Array.prototype.toBase64 = to;
		Uint8Array.fromBase64 = from;
	});

	it('is the browser’s own where it has one', () => {
		Uint8Array.prototype.toBase64 = () => 'by the browser';
		Uint8Array.fromBase64 = vi.fn(() => new Uint8Array([1]));
		expect(toBase64(bytes)).toBe('by the browser');
		expect(fromBase64('AQ==')).toEqual(new Uint8Array([1]));
		expect(Uint8Array.fromBase64).toHaveBeenCalledWith('AQ==');
	});

	it('is the same in a browser that has none', () => {
		Object.assign(Uint8Array.prototype, { toBase64: undefined });
		Object.assign(Uint8Array, { fromBase64: undefined });
		expect(toBase64(bytes)).toBe(text);
		expect(Buffer.from(fromBase64(text)).equals(bytes)).toBe(true);
	});
});
