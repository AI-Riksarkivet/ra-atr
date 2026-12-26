/**
 * The desktop app's window is a web view without a browser around it. What a person knows from the browser and would
 * miss is done here, and what would only do harm is kept away.
 */
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { keep, recall } from './kept.ts';
import { keyIn, WINDOW_KEYS } from './keys.ts';

const SIZE = 'ra-atr-size';

/** How large everything in the window may be: the steps of a browser, up to where the narrowest window still holds it. */
const SIZES: readonly number[] = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3];

const known = (size: number): number => (SIZES.includes(size) ? size : 1);

const NEXT: Readonly<Record<keyof typeof WINDOW_KEYS, (size: number) => number>> = {
	larger: (size) => SIZES.find((each) => each > size) ?? size,
	smaller: (size) => SIZES.findLast((each) => each < size) ?? size,
	usual: () => 1,
};

/** From the app's start to its end. */
export function actAsWindow(): void {
	const web = getCurrentWebview();
	let size = known(Number(recall(SIZE)));
	if (size !== 1) void web.setZoom(size);
	tellHowFine(() => size);
	window.addEventListener('keydown', (e) => {
		const key = keyIn(WINDOW_KEYS, e);
		if (!key) return;
		e.preventDefault();
		size = NEXT[key](size);
		keep(SIZE, size === 1 ? undefined : `${size}`);
		void web.setZoom(size);
	});
	// It stays while the app is worked on, for its "Inspect Element".
	if (import.meta.env.DEV) return;
	window.addEventListener('contextmenu', (e) => {
		if (!isField(e.target) && !isOnChosenText(e)) e.preventDefault();
	});
}

/**
 * WebKit's web view goes on saying how fine the screen is when everything in the window is larger. The page's picture
 * would be drawn with the pixels it had before, and blown up. Edge's says it.
 */
function tellHowFine(size: () => number): void {
	const { get } = Object.getOwnPropertyDescriptor(window, 'devicePixelRatio') ?? {};
	if (!get || 'userAgentData' in navigator) return;
	Object.defineProperty(window, 'devicePixelRatio', { get: () => get.call(window) * size() });
}

/**
 * The web view's own menu is made for the web: its "Reload" breaks off what goes on, and its "Open Link" leads nowhere.
 * It has what a person looks for only where they can paste, and where they have chosen text to copy.
 */
const isField = (target: EventTarget | null): boolean =>
	target instanceof HTMLTextAreaElement ||
	// A tick box has none, and nothing to paste into.
	(target instanceof HTMLInputElement && target.selectionStart !== null);

function isOnChosenText({ clientX, clientY }: MouseEvent): boolean {
	const chosen = getSelection();
	if (!chosen || chosen.isCollapsed) return false;
	return [...chosen.getRangeAt(0).getClientRects()].some(
		({ left, right, top, bottom }) =>
			left <= clientX && clientX <= right && top <= clientY && clientY <= bottom,
	);
}
