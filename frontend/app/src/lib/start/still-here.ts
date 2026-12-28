/** Whether a person still waits for what they have asked for, or has gone on with something else. */
import { takesKeys } from '#lib/keys.ts';
import { opened } from '#lib/opened.ts';

/**
 * Called as something begins that is to lead a person elsewhere once it is there. Tells then whether they are still where
 * they were, and neither write nor have a dialog open: the page is not to go from under their hands. One that they have
 * answered is no longer open, though it has the keyboard until it is gone.
 */
export function staysHere(): () => boolean {
	const { place } = opened;
	const { activeElement: field } = document;
	return () => {
		const { activeElement: now } = document;
		const isElsewhere = now !== field && takesKeys(now) && !now?.closest('[data-state=closed]');
		const isBusy = now instanceof HTMLTextAreaElement || isElsewhere;
		return opened.place === place && !isBusy;
	};
}
