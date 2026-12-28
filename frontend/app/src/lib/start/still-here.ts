/** Whether a person still waits for what they have asked for, or has gone on with something else. */
import { takesKeys } from '#lib/keys.ts';
import { opened } from '#lib/opened.ts';

/**
 * Called as something begins that is to lead a person elsewhere once it is there. Tells then whether they are still where
 * they were, and neither write nor have a dialog open: the page is not to go from under their hands.
 */
export function staysHere(): () => boolean {
	const { place } = opened;
	const { activeElement: field } = document;
	return () => {
		const { activeElement: now } = document;
		const isBusy = now instanceof HTMLTextAreaElement || (now !== field && takesKeys(now));
		return opened.place === place && !isBusy;
	};
}
