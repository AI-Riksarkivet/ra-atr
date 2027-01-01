import { expect, it, vi } from 'vitest';

vi.mock('#lib/ui/draws-on-card.ts', () => ({ drawsOnCard: () => true }));

import type { OnNavigate } from '$app/navigation';
import { goAlong, isAnotherPlace } from './going.ts';

const at = (path: string) => new URL(path, 'https://app.example');

it('moves between places, and in and out of a page, but never from page to page', () => {
	const gallery = at('/viewer?volume=a');
	const page = at('/viewer?volume=a&page=1');
	expect(isAnotherPlace(at('/'), at('/search'))).toBe(true);
	expect(isAnotherPlace(gallery, page)).toBe(true);
	expect(isAnotherPlace(page, gallery)).toBe(true);
	expect(isAnotherPlace(page, at('/viewer?volume=a&page=2'))).toBe(false);
	expect(isAnotherPlace(undefined, page)).toBe(false);
});

it('is no fault where something else was pressed before one got there', async () => {
	const unheard = vi.fn();
	process.on('unhandledRejection', unheard);
	vi.stubGlobal('matchMedia', () => ({ matches: false }));
	vi.stubGlobal('document', {
		querySelector: () => null,
		// The browser asks for the new page only later, when the other one is on its way already.
		startViewTransition: () => ({
			ready: Promise.reject(new Error('skipped')),
			updateCallbackDone: Promise.resolve(),
			finished: Promise.resolve(),
		}),
	});
	const complete = Promise.reject(new Error('navigation aborted'));
	void goAlong({
		from: { url: at('/') },
		to: { url: at('/search') },
		complete,
	} as unknown as OnNavigate);
	await new Promise((resolve) => setTimeout(resolve, 5));
	vi.unstubAllGlobals();
	process.off('unhandledRejection', unheard);
	expect(unheard).not.toHaveBeenCalled();
});

it('lets whoever turns back at once come after the place that was on its way', async () => {
	const skipped = vi.fn();
	let ready = (): void => {};
	vi.stubGlobal('matchMedia', () => ({ matches: false }));
	vi.stubGlobal('document', {
		querySelector: () => null,
		// The browser takes a picture of what is there before it asks for what comes.
		startViewTransition: (change: () => Promise<void>) => {
			ready = () => void change();
			return {
				ready: Promise.resolve(),
				updateCallbackDone: Promise.resolve(),
				finished: Promise.resolve(),
				skipTransition: skipped,
			};
		},
	});
	const shown: string[] = [];
	/** As SvelteKit does it: it waits for `goAlong`, shows the place, and then says that it is there. */
	const go = async (from: string, to: string): Promise<void> => {
		const { promise: complete, resolve } = Promise.withResolvers<void>();
		await goAlong({
			from: { url: at(from) },
			to: { url: at(to) },
			complete,
		} as unknown as OnNavigate);
		shown.push(to);
		resolve();
	};
	const back = go('/search', '/viewer?volume=1&page=1');
	// The page is not shown yet, so for SvelteKit this leads from the search to the search.
	const forward = go('/search', '/search');
	await new Promise((resolve) => setTimeout(resolve, 5));
	expect(skipped).toHaveBeenCalled();
	ready();
	await Promise.all([back, forward]);
	vi.unstubAllGlobals();
	expect(shown).toEqual(['/viewer?volume=1&page=1', '/search']);
});
