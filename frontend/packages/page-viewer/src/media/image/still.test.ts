import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bytesIn, stillOf, stillSize } from './still.ts';

const picture = new Blob(['pixels'], { type: 'image/jpeg' });
const bitmap = { width: 30, height: 20 } as ImageBitmap;
const released = vi.fn();

/** An `<img>` that loads what it is given, or refuses it. */
const elements = (loads: boolean) =>
	class {
		naturalWidth = 60;
		naturalHeight = 40;
		onload?: () => void;
		onerror?: (event: Event) => void;
		set src(url: string) {
			expect(released).not.toHaveBeenCalledWith(url);
			queueMicrotask(() => (loads ? this.onload?.() : this.onerror?.(new Event('error'))));
		}
	};

describe('a still picture', () => {
	beforeEach(() => {
		vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:one');
		vi.spyOn(URL, 'revokeObjectURL').mockImplementation(released);
	});

	afterEach(() => {
		expect(released).toHaveBeenCalledExactlyOnceWith('blob:one');
		released.mockReset();
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
	});

	it('is an element, where the page may show one', async () => {
		const pixels = vi.fn();
		vi.stubGlobal('Image', elements(true));
		vi.stubGlobal('createImageBitmap', pixels);
		expect(stillSize((await stillOf(picture))!)).toEqual({ width: 60, height: 40 });
		expect(pixels).not.toHaveBeenCalled();
	});

	it('is its pixels, where the page may show no address', async () => {
		const pixels = vi.fn(async (_: Blob) => bitmap);
		vi.stubGlobal('Image', elements(false));
		vi.stubGlobal('createImageBitmap', pixels);
		const still = await stillOf(picture);
		expect(still).toBe(bitmap);
		expect(stillSize(still!)).toEqual({ width: 30, height: 20 });
		expect(pixels).toHaveBeenCalledWith(picture);
	});

	it('is nothing, where the bytes are no picture', async () => {
		vi.stubGlobal('Image', elements(false));
		vi.stubGlobal('createImageBitmap', async () => {
			throw new DOMException('The source image could not be decoded.', 'InvalidStateError');
		});
		expect(await stillOf(picture)).toBeNull();
	});
});

it('takes the bytes out of an address that holds them itself', async () => {
	const bytes = bytesIn('data:image/png;base64,AP+A');
	expect(bytes.type).toBe('image/png');
	expect([...new Uint8Array(await bytes.arrayBuffer())]).toEqual([0, 255, 128]);
});
