import { beforeEach, expect, it, vi } from 'vitest';

const graphics = vi.hoisted(() => vi.fn());
vi.mock('#lib/webgpu.ts', () => ({ graphics }));

beforeEach(() => {
	vi.resetModules();
	graphics.mockReset();
});

it.each([
	[{ maker: 'Intel', isBuiltIn: true }, true],
	['noWebGpu', false],
])('takes it that there is none until the browser has said so: %j', async (answer, isThere) => {
	graphics.mockResolvedValue(answer);
	const { drawsOnCard, findCard } = await import('./draws-on-card.ts');
	expect(drawsOnCard()).toBe(false);
	await Promise.all([findCard(), findCard()]);
	expect(drawsOnCard()).toBe(isThere);
	expect(graphics).toHaveBeenCalledOnce();
});
