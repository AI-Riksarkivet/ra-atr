import { expect, it, vi } from 'vitest';
import type { ImageDocument } from '#lib/types.ts';

const { engine } = vi.hoisted(() => ({ engine: { phase: 'ready' } }));
vi.mock('#lib/engine/engine.svelte.ts', () => ({ engine }));
vi.mock('#lib/engine/reading.svelte.ts', () => ({ reading: { resultOf: () => null } }));

const { PageFacts } = await import('./page-facts.svelte.ts');

it('a page in hand has no result yet, and counts as not read while its server is away', () => {
	const page = { pageNumber: 1, groups: [], lines: [] } as unknown as ImageDocument;
	expect(new PageFacts(page).result).toBeNull();
	engine.phase = 'away';
	const facts = new PageFacts(page);
	expect([facts.result, facts.length]).toEqual(['unread', null]);
});
