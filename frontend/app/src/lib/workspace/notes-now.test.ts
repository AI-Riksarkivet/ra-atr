import { expect, it, vi } from 'vitest';
import type { ImageDocument } from '#lib/types.ts';

const { engine, reading, volume } = vi.hoisted(() => ({
	engine: { told: 'ready' },
	reading: {
		picturesAway: null as object | null,
		statusOf: () => 'waiting',
		setbackOf: () => undefined,
	},
	volume: { kind: 'archive' },
}));
vi.mock('#lib/engine/engine.svelte.ts', () => ({ engine }));
vi.mock('#lib/engine/reading.svelte.ts', () => ({ reading }));
vi.mock('#lib/library/library.svelte.ts', () => ({ library: { volumeOf: () => volume } }));

const { notesNow } = await import('./notes-now.svelte.ts');
const page = { id: 'R1/1', groups: [], lines: [] } as unknown as ImageDocument;
const kinds = () => notesNow(page).map(({ kind }) => kind);

it('a page waits for the archive’s pictures only where it gives none, and the page is from there', () => {
	expect(kinds()).toEqual(['waiting']);
	reading.picturesAway = {};
	expect(kinds()).toEqual(['pictures']);
	volume.kind = 'files';
	expect(kinds()).toEqual(['waiting']);
	engine.told = 'away';
	expect(kinds()).toEqual(['engine']);
});
