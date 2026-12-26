import { beforeEach, expect, it, vi } from 'vitest';
import { partsOf } from '@ra-atr/document';

const visited = vi.hoisted(() => ({ url: new URL('http://localhost/viewer') }));
vi.mock('$app/state', () => ({ page: visited }));

const { library } = await import('#lib/library/library.svelte.ts');
const { opened } = await import('./opened.ts');

const size = { width: 1000, height: 800 };
const add = (id: string, length: number) =>
	library.addArchive({
		id,
		title: id,
		pages: Array.from({ length }, (_, i) => ({ number: i + 1, size })),
	});
/** What is open at this address. */
const at = (search: string) => {
	visited.url = new URL(`http://localhost/viewer${search}`);
	return { volume: opened.volume?.id, page: opened.page?.id };
};

beforeEach(() => {
	for (const { id } of library.volumes) library.remove(id);
	add('R1', 3);
	add('R2', 1);
});

it('is what the address names', () => {
	expect(at('')).toEqual({ volume: undefined, page: undefined });
	expect(at('?volume=R1')).toEqual({ volume: 'R1', page: undefined });
	expect(at('?volume=R1&page=2')).toEqual({ volume: 'R1', page: 'R1/2' });
	expect(at('?volume=R9&page=2')).toEqual({ volume: undefined, page: undefined });
	expect(at('?volume=R1&page=9')).toEqual({ volume: 'R1', page: undefined });
});

it('is the scan’s first page where the one in the address is gone', () => {
	expect(at('?volume=R1&page=2-right').page).toBe('R1/2');
	library.arrange(library.page('R1/2')!, partsOf({ as: 'pages', turn: 0, at: 0.5 }, size));
	expect(at('?volume=R1&page=2-right').page).toBe('R1/2-right');
	expect(at('?volume=R1&page=2').page).toBe('R1/2');
});

it('is the only page of a volume, whether the address names it or not', () => {
	expect(at('?volume=R2').page).toBe('R2/1');
	expect(at('?volume=R2&page=1').page).toBe('R2/1');
});
