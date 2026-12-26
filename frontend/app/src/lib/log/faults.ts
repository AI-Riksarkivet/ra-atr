/** Errors that nobody in the app has caught: which of them count, and noting those that do. */
import { faultOf, note, type Fault } from './note.ts';

/** What the browser says where a part of the app that is only fetched when it is needed cannot be had. */
const NOT_FETCHED =
	/dynamically imported module|Importing a module script failed|Unable to preload CSS/i;

const WHAT = {
	'app.fault': 'Something went wrong that the app did not expect',
	'app.part': 'A part of the app could not be fetched',
} as const;

/** What such an error is noted as; null where there is nothing wrong, or not with the app. */
export function nameOf({ type, message, stack = '' }: Fault): keyof typeof WHAT | null {
	// Something was given up on purpose.
	if (type === 'AbortError') return null;
	// The browser puts off to its next picture what did not fit into this one.
	if (message.startsWith('ResizeObserver loop')) return null;
	// All that a browser says of an error in a script from elsewhere, and the app has none of those.
	if (/^Script error\.?$/.test(message)) return null;
	if (/\b(chrome|moz|safari-web)-extension:/.test(message + stack)) return null;
	return NOT_FETCHED.test(message) ? 'app.part' : 'app.fault';
}

function noteFault(error: unknown): void {
	const name = nameOf(faultOf(error));
	if (name) note('error', name, WHAT[name], { error });
}

/**
 * Note every promise that fails with nobody waiting for it. A worker does that itself: the page is told of an error that
 * is thrown in one, and of no promise.
 */
export function watchPromises(): void {
	addEventListener('unhandledrejection', ({ reason }) => noteFault(reason));
}

/** Note every error in the page that nobody catches. */
export function watchFaults(): void {
	watchPromises();
	addEventListener('error', ({ error, message }) => noteFault(error ?? message));
}
