/**
 * How the app goes from one place to another: what was there fades into what comes, the line in the top bar moves along to
 * the new place, and the picture that was pressed grows into the page that it is of. It is short, moves nothing that a
 * person is about to press, and is left out for whoever has asked for less motion, and where the browser cannot do it.
 */
import type { OnNavigate } from '$app/navigation';
import { drawsOnCard } from '#lib/ui/draws-on-card.ts';
import { isLessMotion } from '#lib/ui/less-motion.ts';

/** The name of the picture that grows, on both sides (`app.css`). */
const GROWS = 'page-picture';

const pageIn = (url: URL | undefined): string | null => url?.searchParams.get('page') ?? null;

/** From page to page within a volume nothing moves: that is done a thousand times a day. */
export function isAnotherPlace(from: URL | undefined, to: URL | undefined): boolean {
	if (!from || !to) return false;
	return from.pathname !== to.pathname || (pageIn(from) === null) !== (pageIn(to) === null);
}

/** The picture in the link that was pressed, if it leads to a page. */
function pressedPicture(to: URL): HTMLElement | null {
	if (pageIn(to) === null) return null;
	const link = document.activeElement?.closest('a');
	return link?.querySelector<HTMLElement>('img, canvas') ?? null;
}

const nameIt = (element: Element | null, name: string): void =>
	(element as HTMLElement | null)?.style.setProperty('view-transition-name', name);

/** What is on its way now: how it is cut short, and when its place is there. */
let under: { cut: () => void; there: Promise<void> } | null = null;

export function goAlong(navigation: OnNavigate): Promise<void> | undefined {
	if (!under) return moveAlong(navigation);
	// SvelteKit shows a place once this is done with it, also one that somebody has left meanwhile: the last one has to
	// come last, or the page that was turned back from would lie over it.
	under.cut();
	return under.there.then(() => moveAlong(navigation));
}

function moveAlong({ from, to, complete }: OnNavigate): Promise<void> | undefined {
	if (!to || !document.startViewTransition || !isAnotherPlace(from?.url, to.url)) return;
	// Without a graphics card the whole window would fade in jerks.
	if (isLessMotion() || !drawsOnCard()) return;
	// Whoever presses something else meanwhile goes there instead: this one is given up, and that is no fault.
	const there = complete.catch(() => {});
	const picture = pressedPicture(to.url);
	nameIt(picture, GROWS);
	return new Promise((go) => {
		const going = document.startViewTransition(async () => {
			nameIt(picture, '');
			go();
			await there;
			if (picture) nameIt(document.querySelector('[data-stage]'), GROWS);
		});
		const mine = { cut: () => going.skipTransition(), there };
		under = mine;
		void there.then(() => {
			if (under === mine) under = null;
		});
		const done = (): void => nameIt(document.querySelector('[data-stage]'), '');
		// It is given up where the window is hidden, or the next one has begun: the person is there all the same.
		going.ready.catch(() => {});
		going.updateCallbackDone.catch(() => {});
		going.finished.then(done, done);
	});
}
