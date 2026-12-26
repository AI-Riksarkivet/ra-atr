/**
 * The keyboard shortcuts: how one is declared, how a handler asks whether a key pressed is it, and what the open page
 * offers, which the one sheet lists (`shortcut-sheet.svelte`). A surface declares its shortcuts once, as a table, and its
 * handler asks {@link pressed} of that table's entries, so the sheet, the buttons that name their key and what the key
 * does are one list: a key changed in the table is changed everywhere.
 *
 * A press is written `Mod+Shift+Z`: modifiers, then the key by its name (`KeyboardEvent.key`), a letter in upper case.
 * `Mod` is Ctrl, and Cmd too. `Digit` is any of 1 to 9.
 */
import { untrack } from 'svelte';
const mac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.userAgent);

export interface Shortcut {
	/** Each way of pressing it. */
	readonly press: readonly string[];
	/** What it does, in words, beginning with a capital. */
	readonly does: string;
}

export interface ShortcutGroup {
	readonly heading: string;
	/** What holds for the whole group, where it needs saying (when its keys are the page's). */
	readonly note?: string;
	readonly items: readonly Shortcut[];
}

const MODIFIERS = new Set(['Mod', 'Alt', 'Shift']);

function parts(press: string): { mods: ReadonlySet<string>; key: string } {
	const split = press === '+' ? ['+'] : press.split('+');
	const key = split.at(-1) === '' ? '+' : (split.at(-1) ?? '');
	return { mods: new Set(split.filter((part) => MODIFIERS.has(part))), key };
}

const letter = (key: string): boolean => /^[A-Z]$/.test(key);

/** Whether `e` is `press`. A letter is read whatever its case, and by its place on the keyboard where Alt is held, since
 *  Alt makes another character of it on some layouts; a digit by its place too. Shift is asked for only where the
 *  press names it, and so is Alt on a character that is no letter, which some layouts need it to type (`[`). */
function matches(e: KeyboardEvent, press: string): boolean {
	const { mods, key } = parts(press);
	if (mods.has('Mod') !== (e.ctrlKey || e.metaKey)) return false;
	if (mods.has('Shift') && !e.shiftKey) return false;
	const typed = key.length === 1 && !letter(key);
	if (mods.has('Alt') ? !e.altKey : e.altKey && !typed && key !== 'Digit') return false;
	if (key === 'Digit') return /^(?:Digit|Numpad)[1-9]$/.test(e.code) || /^[1-9]$/.test(e.key);
	if (letter(key)) return mods.has('Alt') ? e.code === `Key${key}` : e.key.toUpperCase() === key;
	return e.key === (key === 'Space' ? ' ' : key);
}

/** Whether the key `e` pressed is `shortcut`. */
export const pressed = (e: KeyboardEvent, shortcut: Shortcut): boolean =>
	shortcut.press.some((press) => matches(e, press));

const NAMES: Readonly<Record<string, string>> = {
	Mod: mac ? '⌘' : 'Ctrl',
	Alt: mac ? '⌥' : 'Alt',
	ArrowLeft: '←',
	ArrowRight: '→',
	ArrowUp: '↑',
	ArrowDown: '↓',
	Escape: 'Esc',
	Delete: 'Del',
	Backspace: '⌫',
	PageUp: 'Page Up',
	PageDown: 'Page Down',
	Digit: '1–9',
	'-': '−',
};

/** `press` as its keys are printed: `['Ctrl', 'Shift', 'Z']`. */
export function keycaps(press: string): string[] {
	const { mods, key } = parts(press);
	return [...['Mod', 'Alt', 'Shift'].filter((mod) => mods.has(mod)), key].map(
		(name) => NAMES[name] ?? name,
	);
}

const ARROWS = ['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown'];

/** Each way of pressing `shortcut` as its keys are printed. The four arrows are one key cap; `=` and `_`, the keys + and
 *  − stand on, pressed with and without Shift, are named by them alone. */
export function printed(shortcut: Shortcut): string[][] {
	const presses = shortcut.press.filter((press) => press !== '=' && press !== '_');
	const first = presses[0] ?? '';
	const held = first.slice(0, first.length - parts(first).key.length);
	return presses.length === ARROWS.length && ARROWS.every((key) => presses.includes(held + key))
		? [[...keycaps(first).slice(0, -1), ARROWS.map((key) => NAMES[key]).join(' ')]]
		: presses.map(keycaps);
}

/** `shortcut`'s first press in a line of text, as a tooltip names it: "Ctrl+S". */
export const keyText = (shortcut: Shortcut): string => keycaps(shortcut.press[0] ?? '').join('+');

/** `shortcut` as `aria-keyshortcuts` writes it (WAI-ARIA: `Control+Z Meta+Z`). */
export const ariaKeys = (shortcut: Shortcut): string =>
	shortcut.press
		.flatMap((press) => {
			const named = press.replace('Digit', '1').replace(/\+\+$|^\+$/, 'Plus');
			return named.includes('Mod')
				? [named.replace('Mod', 'Control'), named.replace('Mod', 'Meta')]
				: [named];
		})
		.join(' ');

/** What every page answers to. */
export const EVERYWHERE = {
	palette: { press: ['Mod+K'], does: 'Go to a place, or run what the page offers' },
	sheet: { press: ['?'], does: 'Show these shortcuts' },
	// The design system's own (`SIDEBAR_KEYBOARD_SHORTCUT`), which its sidebar answers to.
	sidebar: { press: ['Mod+B'], does: 'Open or collapse the sidebar' },
} as const satisfies Record<string, Shortcut>;

/** What the open page offers, handed over by its parts as they mount. */
class Offered {
	#offers = $state.raw<readonly { groups: () => readonly ShortcutGroup[] }[]>([]);
	/** Whether the sheet is open. */
	open = $state(false);

	/** Offer `groups` until the returned function is called; read again as what they are made of changes. */
	offer(groups: () => readonly ShortcutGroup[]): () => void {
		const mine = { groups };
		// Untracked: a part offers from an effect, which must not run again for another part's offer.
		this.#offers = [...untrack(() => this.#offers), mine];
		return () => {
			this.#offers = this.#offers.filter((offer) => offer !== mine);
		};
	}

	/** Every group of the page in front, in the order its parts mounted, and what every page answers to last. */
	get groups(): readonly ShortcutGroup[] {
		return [
			...this.#offers.flatMap((offer) => offer.groups()),
			{ heading: 'Everywhere', items: Object.values(EVERYWHERE) },
		].filter((group) => group.items.length > 0);
	}
}

export const shortcuts = new Offered();
