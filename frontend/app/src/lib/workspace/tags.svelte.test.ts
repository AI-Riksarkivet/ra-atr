import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLocale } from '#lib/i18n.svelte.ts';

beforeEach(() => {
	const kept = new Map<string, string>();
	vi.stubGlobal('localStorage', {
		getItem: (key: string) => kept.get(key) ?? null,
		setItem: (key: string, value: string) => kept.set(key, value),
		removeItem: (key: string) => kept.delete(key),
	});
	vi.resetModules();
	setLocale('en');
});
afterEach(() => vi.unstubAllGlobals());
const load = () => import('./tags.svelte.ts');

describe('the kinds of tag', () => {
	it('keeps a kind of the person’s own for the next visit', async () => {
		const { ownKinds } = await load();
		expect(ownKinds.add('Ship')).toBe('ship');
		ownKinds.add('ship');
		expect(ownKinds.all).toEqual(['ship']);
		vi.resetModules();
		expect((await load()).ownKinds.all).toEqual(['ship']);
	});

	it('has no second kind for one that is there already', async () => {
		const { ownKinds } = await load();
		expect(ownKinds.add('Person')).toBe('person');
		expect(ownKinds.all).toEqual([]);
	});

	it('takes no name without a letter', async () => {
		const { ownKinds } = await load();
		expect(ownKinds.add('  ')).toBeNull();
		expect(ownKinds.all).toEqual([]);
	});

	it('has the usual ones first, and the others by their names', async () => {
		const { inTagOrder } = await load();
		expect(inTagOrder(['ship', 'date', 'farm', 'person', 'ship'])).toEqual([
			'person',
			'date',
			'farm',
			'ship',
		]);
	});

	it('gives a kind the same colour always', async () => {
		const { tagColour } = await load();
		expect(tagColour('ship')).toBe(tagColour('ship'));
		expect(new Set(['person', 'place', 'date'].map(tagColour)).size).toBe(3);
	});
});

describe('what the model looks for', () => {
	it('is people, places and dates, until the person chooses otherwise', async () => {
		const { lookedFor } = await load();
		expect(lookedFor.chosen).toEqual(['person', 'place', 'date']);
		lookedFor.turn('date', false);
		lookedFor.turn('money', true);
		expect(lookedFor.chosen).toEqual(['person', 'place', 'money']);
		vi.resetModules();
		expect((await load()).lookedFor.chosen).toEqual(['person', 'place', 'money']);
	});

	it('can be a kind of the person’s own, for as long as they have it', async () => {
		const { lookedFor, ownKinds } = await load();
		ownKinds.add('ship');
		expect(lookedFor.choices.at(-1)).toBe('ship');
		lookedFor.turn('ship', true);
		expect(lookedFor.chosen).toContain('ship');
		ownKinds.remove('ship');
		expect(lookedFor.chosen).not.toContain('ship');
	});

	it('knows a learned kind by its name in the person’s language', async () => {
		const { ownKinds, tagName } = await load();
		(await import('#lib/i18n.svelte.ts')).setLocale('sv');
		expect(ownKinds.add('Pengar')).toBe('money');
		expect(tagName('money')).toBe('Pengar');
	});
});
