import { expect, it, vi } from 'vitest';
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
