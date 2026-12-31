import { describe, expect, it } from 'vitest';
import { AMPLE, buffersToKeep } from './room';

describe('the buffers that the runtime keeps on the graphics card', () => {
	const cardWith = (free: number) => async (bytes: number) => bytes <= free;

	it('are kept for speed where there is room for all of them', async () => {
		expect(await buffersToKeep(cardWith(AMPLE))).toBe('bucket');
	});

	it('are let go of where there is not', async () => {
		expect(await buffersToKeep(cardWith(AMPLE - 1))).toBe('lazyRelease');
	});
});
