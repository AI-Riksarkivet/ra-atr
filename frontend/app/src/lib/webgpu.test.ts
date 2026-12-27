import { afterEach, describe, expect, it, vi } from 'vitest';
import { graphics, hasRoomFor } from './webgpu.ts';

afterEach(() => vi.unstubAllGlobals());

const LINUX = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/151.0.0.0 Safari/537.36';

/** A browser with this for its WebGPU. */
function browser(requestAdapter?: () => Promise<object | null>, isSecureContext = true): void {
	const gpu = requestAdapter && { requestAdapter };
	vi.stubGlobal('navigator', { userAgent: LINUX, gpu });
	vi.stubGlobal('isSecureContext', isSecureContext);
	vi.stubGlobal('GPUBufferUsage', { STORAGE: 128 });
}

describe('the graphics card that a page can compute on', () => {
	it('is told with its maker, and whether it is a part of the processor', async () => {
		const seen = async (vendor: string, description = '') => {
			browser(async () => ({ info: { vendor, architecture: '', description } }));
			return graphics();
		};
		expect(await seen('nvidia')).toEqual({ maker: 'NVIDIA', isBuiltIn: false });
		expect(await seen('intel')).toEqual({ maker: 'Intel', isBuiltIn: true });
		expect(await seen('amd', 'AMD Radeon(TM) Graphics')).toEqual({ maker: 'AMD', isBuiltIn: true });
		// Its own kind of graphics, fast enough.
		expect(await seen('apple')).toEqual({ maker: 'Apple', isBuiltIn: false });
		expect(await seen('somebody')).toEqual({ maker: '', isBuiltIn: false });
	});

	it('is there also where the browser says nothing of it', async () => {
		browser(async () => ({}));
		expect(await graphics()).toEqual({ maker: '', isBuiltIn: false });
	});

	it('is another one where there is no fast one', async () => {
		const requestAdapter = vi.fn(async (which?: object) =>
			which ? null : { info: { vendor: 'intel' } },
		);
		browser(requestAdapter);
		expect(await graphics()).toEqual({ maker: 'Intel', isBuiltIn: true });
	});

	it('is found by a browser that has only just been started', async () => {
		const requestAdapter = vi.fn<(which?: object) => Promise<object | null>>(async (which) =>
			which ? { info: { vendor: 'nvidia' } } : { info: { vendor: 'intel' } },
		);
		requestAdapter.mockResolvedValueOnce(null).mockResolvedValueOnce(null);
		browser(requestAdapter);
		expect(await graphics()).toEqual({ maker: 'NVIDIA', isBuiltIn: false });
	});

	it.each([
		['the browser has no WebGPU', undefined, true, 'noWebGpu'],
		['the page did not come over https', undefined, false, 'insecure'],
		['the browser finds none', async () => null, true, 'noCard'],
		['asking for it fails', () => Promise.reject(new Error('no')), true, 'noCard'],
		['software stands in', async () => ({ info: { isFallbackAdapter: true } }), true, 'noCard'],
		['it does so in an older browser', async () => ({ isFallbackAdapter: true }), true, 'noCard'],
	])('is not there where %s', async (_, requestAdapter, isSecure, why) => {
		browser(requestAdapter, isSecure);
		expect(await graphics()).toBe(why);
	});
});

describe('the room on the graphics card', () => {
	const GB = 1e9;

	/** A card with so many bytes free, and what has been asked of it. */
	function card(free: number, { isLost = false } = {}) {
		let taken = 0;
		let refused: object | null = null;
		const device = {
			pushErrorScope: vi.fn(),
			createBuffer: vi.fn(({ size }: { size: number }) => {
				if (taken + size > free) refused = new Error('out of memory');
				else taken += size;
			}),
			popErrorScope: async () => (isLost ? new Promise(() => {}) : refused),
			lost: isLost ? Promise.resolve({ reason: 'unknown' }) : new Promise(() => {}),
			destroy: vi.fn(() => (taken = 0)),
		};
		browser(async () => ({ requestDevice: async () => device }));
		return device;
	}

	it('is enough where the card gives as much, and is given back', async () => {
		const device = card(4 * GB);
		expect(await hasRoomFor(3 * GB)).toBe(true);
		expect(device.pushErrorScope).toHaveBeenCalledExactlyOnceWith('out-of-memory');
		const asked = device.createBuffer.mock.calls.reduce((sum, [{ size }]) => sum + size, 0);
		expect(asked).toBeGreaterThanOrEqual(3 * GB);
		expect(asked).toBeLessThan(3.3 * GB);
		expect(device.destroy).toHaveBeenCalledOnce();
	});

	it('is too little where the card refuses, or gives up over it', async () => {
		const device = card(2 * GB);
		expect(await hasRoomFor(3 * GB)).toBe(false);
		expect(device.destroy).toHaveBeenCalledOnce();
		card(4 * GB, { isLost: true });
		expect(await hasRoomFor(3 * GB)).toBe(false);
	});

	it('is not known where there is no card to ask, which is not told here', async () => {
		browser();
		expect(await hasRoomFor(3 * GB)).toBe(true);
		browser(async () => null);
		expect(await hasRoomFor(3 * GB)).toBe(true);
		browser(async () => ({ requestDevice: () => Promise.reject(new Error('no')) }));
		expect(await hasRoomFor(3 * GB)).toBe(true);
	});
});
