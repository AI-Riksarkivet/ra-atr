/** What the app's tooltip says, and of which element. */

export interface Tip {
	text: string;
	/** The keys that do the same, each way as it is printed on the keyboard. */
	keys: string[];
}

/** What can be read off an element. */
export interface Reading {
	/** The words that can be seen on it. */
	words: string;
	/** They do not fit, and are cut off. */
	cut?: boolean;
	/** Its name, where a screen reader is given another than those: `aria-label`, or words that are hidden from sight. */
	name?: string | null;
	/** `aria-description`: more than its name. */
	about?: string | null;
	/** `aria-keyshortcuts`, where the keys cannot be read on it, as they can in a menu. */
	shortcuts?: string | null;
	/** Its own menu or panel is open. */
	open?: boolean;
}

/** What stands on a key, where `aria-keyshortcuts` calls it something else. */
const CAPS: Readonly<Record<string, string>> = {
	Control: 'Ctrl',
	Meta: '⌘',
	Escape: 'Esc',
	Delete: 'Del',
	Plus: '+',
	'-': '−',
	ArrowLeft: '←',
	ArrowRight: '→',
	ArrowUp: '↑',
	ArrowDown: '↓',
};

/** `Control+Z Meta+Z` on this computer's keyboard: only one of the two is there to be pressed. */
export function capsOf(shortcuts: string, isMac: boolean): string[] {
	const [here, elsewhere] = isMac ? ['Meta', 'Control'] : ['Control', 'Meta'];
	const ways = shortcuts
		.split(/\s+/)
		.filter(Boolean)
		.map((way) => way.split('+'));
	const chooses = ways.some((keys) => keys.includes(here));
	return ways
		.filter((keys) => !chooses || !keys.includes(elsewhere))
		.map((keys) => keys.map((key) => CAPS[key] ?? key).join('+'));
}

const plain = (text: string): string => text.replace(/\s+/g, ' ').trim().toLowerCase();

/** What an element has to say that cannot be seen on it. */
export function tipOf(reading: Reading, isMac: boolean): Tip | null {
	const { words, cut, name, about, shortcuts, open } = reading;
	// Its panel stands where the tip would, and says more.
	if (open) return null;
	const keys = capsOf(shortcuts ?? '', isMac);
	const unseen = name && plain(name) !== plain(words) ? name : null;
	const text = about || unseen || (cut || keys.length > 0 ? words : '');
	return text ? { text: text.trim(), keys } : null;
}

export interface Tipped extends Tip {
	element: Element;
}

/** The event of an element whose tip is to be shown at once (`showTip`). */
export const SAY = 'tip';

/**
 * What may have something to say: whatever can be pressed, a divider, and a text that can be cut off. `data-tip="none"`
 * is for what shows already what its tip would say, such as a link with the picture that it goes to.
 */
const SPEAKING = `:is(${[
	'[aria-description]',
	'[aria-keyshortcuts]',
	'button',
	'a[href]',
	'label',
	'input:is([type=checkbox], [type=radio])',
	'[role=separator][aria-label]',
	'.truncate',
].join()}):not([data-tip=none])`;
/** What the keyboard can stand on with a text in it that is cut off. */
const HOLDING = 'a, button, [role=treeitem]';

/**
 * The words on it: not those that only a screen reader gets, which are kept on a single pixel (`sr-only`), and not those
 * that keep a button as wide as it is and are not to be seen (`invisible`).
 */
function wordsOn(element: Element): string {
	const texts = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
	let words = '';
	while (texts.nextNode()) {
		const { parentElement, data } = texts.currentNode as Text;
		const isSeen = getComputedStyle(parentElement!).visibility === 'visible';
		if (isSeen && parentElement!.offsetWidth > 1) words += data;
	}
	return words;
}

function read(element: Element): Tip | null {
	// A label is pointed at for what it belongs to.
	const control = element instanceof HTMLLabelElement ? (element.control ?? element) : element;
	const said = (what: string): string | null => control.getAttribute(`aria-${what}`);
	const words = wordsOn(element);
	return tipOf(
		{
			words,
			cut: element.scrollWidth > element.clientWidth && element.matches('.truncate'),
			name: said('label') ?? (words.trim() ? null : element.textContent),
			about: said('description'),
			shortcuts: element.querySelector('kbd') ? null : said('keyshortcuts'),
			open: said('expanded') === 'true' && said('haspopup') !== null,
		},
		/Mac|iP/.test(navigator.platform),
	);
}

/** The nearest element round `target` that has something to say. */
export function tipAt(target: Element): Tipped | null {
	let element = target.closest(SPEAKING);
	while (element) {
		const tip = read(element);
		if (tip) return { ...tip, element };
		element = element.parentElement?.closest(SPEAKING) ?? null;
	}
	return null;
}

/** The same for what the keyboard stands on, which has the texts in it as well. */
export function tipOn(focused: Element): Tipped | null {
	const tip = tipAt(focused);
	if (tip || !focused.matches(HOLDING)) return tip;
	for (const text of focused.querySelectorAll('.truncate')) {
		const cut = read(text);
		if (cut) return { ...cut, element: focused };
	}
	return null;
}
