import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { partsOf } from '@ra-atr/document';

const visited = vi.hoisted(() => ({ url: new URL('http://localhost/viewer') }));
vi.mock('$app/state', () => ({ page: visited }));

const kept = new Map<string, string>();
vi.stubGlobal('localStorage', {
	getItem: (name: string) => kept.get(name) ?? null,
	setItem: (name: string, value: string) => kept.set(name, value),
	removeItem: (name: string) => kept.delete(name),
});

const { library } = await import('#lib/library/library.svelte.ts');
const { opened } = await import('./opened.ts');
const { pagePath, volumePath } = await import('./addresses.ts');
const { libraryId } = await import('#lib/library/library-id.ts');
const { Visits } = await import('./visits.ts');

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

describe('the address of a library’s volume', () => {
	const address = 'https://library.example/iiif/1/manifest?of=letters&v=2';
	const id = libraryId(address);
	const linked = (volumeId: string, manifest: string) => {
		at(`?volume=${volumeId}&page=1&manifest=${encodeURIComponent(manifest)}`);
		return opened.manifest;
	};

	it('says where its manifest is, and opens it where the volume has never been', () => {
		const image = 'https://library.example/1.jpg';
		const { pages } = library.addLibrary({ address, title: 'L', pages: [{ number: 1, image }] });
		const paths = [volumePath(id), pagePath(pages[0])];
		library.remove(id);
		for (const path of paths) {
			visited.url = new URL(path, 'http://localhost');
			expect([opened.volumeId, opened.manifest]).toEqual([id, address]);
		}
		expect(opened.pageName).toBe('1');
		expect(volumePath('R1')).toBe('/viewer?volume=R1');
		at('?volume=R1');
		expect(opened.manifest).toBeNull();
	});

	it.each([
		['that is not of this volume', 'https://other.example/manifest'],
		['without encryption', 'http://library.example/manifest'],
		['that is none of the web', 'javascript:alert(1)'],
		['that names another site before its own', 'https://library.example@other.example/manifest'],
		['that leads on to another one', `https://library.example/?manifest=https://other.example/m`],
		['that is no address', 'manifest'],
	])('is not followed to one %s', (what, manifest) => {
		expect(
			linked(what === 'that is not of this volume' ? id : libraryId(manifest), manifest),
		).toBeNull();
	});
});

describe('where a person was last', () => {
	const volume = (id: string) => library.volume(id)!;
	const page = (id: string) => library.page(id)!;
	const order = () => opened.latestFirst(library.volumes).map(({ id }) => id);
	let now = Date.now();
	/** A minute later than anything before it. */
	const later = (then: () => void) => {
		vi.setSystemTime((now += 60_000));
		then();
	};

	beforeEach(() => {
		vi.useFakeTimers({ toFake: ['Date'], now });
		library.restored = true;
	});
	afterEach(() => {
		vi.useRealTimers();
		library.restored = false;
	});

	it('is a page of each volume, also once its gallery is open again', () => {
		expect(opened.lastOf(volume('R1'))).toBeUndefined();
		later(() => opened.remember(volume('R1'), page('R1/2')));
		later(() => opened.remember(volume('R1')));
		expect(opened.lastOf(volume('R1'))?.id).toBe('R1/2');
		expect(opened.lastOf(volume('R2'))).toBeUndefined();
	});

	it('puts the volume first that was opened last, and a new one before all others', () => {
		later(() => opened.remember(volume('R1')));
		expect(order()).toEqual(['R1', 'R2']);
		later(() => opened.remember(volume('R2'), page('R2/1')));
		expect(order()).toEqual(['R2', 'R1']);
		expect(opened.wasIn(volume('R1'))).toBe(true);
		later(() => add('R3', 2));
		expect(order()).toEqual(['R3', 'R2', 'R1']);
		expect(opened.wasIn(volume('R3'))).toBe(false);
		library.remove('R3');
	});

	it('is known at the next visit, and of what another window has opened meanwhile', () => {
		later(() => opened.remember(volume('R1'), page('R1/3')));
		const other = new Visits(() => true);
		expect(other.of('R1')?.page).toBe('R1/3');
		later(() => other.note('R1', 'R1/2'));
		later(() => opened.remember(volume('R2')));
		expect(opened.lastOf(volume('R1'))?.id).toBe('R1/2');
	});

	it('goes with the volume, and is held for so many of them only', () => {
		later(() => opened.remember(volume('R1'), page('R1/3')));
		library.remove('R1');
		later(() => opened.remember(volume('R2')));
		expect(new Visits(() => true).of('R1')).toBeUndefined();
		const many = new Visits(() => true);
		for (let i = 0; i < 60; i++) later(() => many.note(`V${i}`));
		const again = new Visits(() => true);
		expect(again.of('V9')).toBeUndefined();
		expect(again.of('V10')).toBeDefined();
		expect(again.of('V59')).toBeDefined();
	});

	it('is nowhere where what was kept is something else', () => {
		for (const text of ['{"R1":1}', '[["R1"]]', '[["R1",{"page":"R1/1"}]]', '[1,null]', 'x']) {
			kept.set('ra-atr-visits', text);
			expect(new Visits(() => true).of('R1')).toBeUndefined();
		}
	});
});
