/**
 * A private Space of Hugging Face, as the Hub shows it: inside its own page. The Hub opens the app with a signature in
 * the address (`?__sign=…`), and the Space refuses every request without one, be it in the request's own address or in
 * that of whoever asks. (A cookie does as well, but browsers send none to a frame of another site.) So the app's address
 * keeps the signature wherever a person goes in it, and what asks for files by itself gets it into its own address: a
 * worker, and the stylesheet with its fonts.
 */

const NAME = '__sign';

const signatureHere = (): string | null => new URL(location.href).searchParams.get(NAME);

/** An address of the app's own, with the signature where the app was opened with one. All others stay as they are. */
export function signed(address: string | URL): string {
	const whole = new URL(address, location.href);
	const signature = signatureHere();
	if (signature && whole.href.startsWith(`${location.origin}/`))
		whole.searchParams.set(NAME, signature);
	return whole.href;
}

/**
 * To be called before anything else is fetched. Does nothing where the app is not in a frame, or has no signature.
 * When it is over, the app can be drawn with its own fonts.
 */
export async function keepSignature(): Promise<void> {
	const { parent, self, Worker: Plain } = globalThis;
	if (parent === self || !signatureHere()) return;
	for (const change of ['pushState', 'replaceState'] as const) {
		const plain = history[change].bind(history);
		history[change] = (state, unused, address) => plain(state, unused, address && signed(address));
	}
	globalThis.Worker = class extends Plain {
		constructor(script: string | URL, options?: WorkerOptions) {
			super(signed(script), options);
		}
	};
	const sheets = document.querySelectorAll<HTMLLinkElement>('link[rel=stylesheet]');
	await Promise.all(Array.from(sheets, addSigned));
}

/**
 * Put the same stylesheet with the signature behind this one: of two fonts by the same name the browser takes the later.
 * This one stays, since Vite would put it back, behind the other.
 */
function addSigned(sheet: HTMLLinkElement): Promise<unknown> {
	const { promise, resolve } = Promise.withResolvers();
	const copy = sheet.cloneNode() as HTMLLinkElement;
	for (const over of ['load', 'error']) copy.addEventListener(over, resolve);
	copy.href = signed(sheet.href);
	sheet.after(copy);
	return promise;
}
