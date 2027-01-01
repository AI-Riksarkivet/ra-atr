/**
 * The app's keys, in one table: the handlers ask it what a key does, the buttons that do the same name the key in their
 * tips, and the list of all keys shows it (`shell/KeySheet.svelte`).
 */
import { isTauri } from '@tauri-apps/api/core';
import { ariaKeys, pressed, STAGE_KEYS, type Shortcut } from '@ra-atr/page-viewer/light';
import type { TranslationKey } from '#lib/i18n.svelte.ts';

/** A press is written `Mod+Shift+Z`; `Mod` is Ctrl, and Cmd on a Mac. */
export interface Key extends Shortcut {
	readonly does: TranslationKey;
}

/** Where the browser searches the page itself, the key is the browser's. The desktop app's window has none around it. */
const SEARCH = isTauri() ? (['/', 'Mod+F'] as const) : (['/'] as const);

const PAGES = {
	before: { press: ['ArrowLeft', 'PageUp'], does: 'pager.before' },
	after: { press: ['ArrowRight', 'PageDown'], does: 'pager.after' },
	go: { press: ['P'], does: 'pager.go' },
	gallery: { press: ['G'], does: 'keys.gallery' },
} as const satisfies Record<string, Key>;

const TOOLS = {
	read: { press: ['Mod+Enter'], does: 'keys.read' },
	region: { press: ['R'], does: 'tools.region' },
	hand: { press: ['H'], does: 'tools.hand' },
	lens: { press: ['Z'], does: 'tools.lens' },
	arrange: { press: ['C'], does: 'tools.arrange' },
	fullscreen: { press: ['F'], does: 'tools.fullscreen' },
	print: { press: ['Mod+P'], does: 'tools.print' },
	leave: { press: ['Escape'], does: 'keys.leave' },
} as const satisfies Record<string, Key>;

const MARKS = {
	regions: { press: ['B'], does: 'tools.regions' },
	lines: { press: ['L'], does: 'tools.lines' },
	words: { press: ['W'], does: 'tools.words' },
	attention: { press: ['A'], does: 'tools.attention' },
	bare: { press: ['M'], does: 'keys.bare' },
} as const satisfies Record<string, Key>;

const TEXT = {
	lineBefore: { press: ['ArrowUp'], does: 'keys.line.before' },
	lineAfter: { press: ['ArrowDown'], does: 'keys.line.after' },
	earlier: { press: ['Alt+ArrowUp'], does: 'keys.earlier' },
	later: { press: ['Alt+ArrowDown'], does: 'keys.later' },
	edit: { press: ['E'], does: 'line.edit' },
	check: { press: ['K'], does: 'keys.check' },
	checkPage: { press: ['Shift+K'], does: 'page.check' },
	tags: { press: ['Shift+N'], does: 'tags' },
	remove: { press: ['Delete', 'Backspace'], does: 'keys.remove' },
	undo: { press: ['Mod+Z'], does: 'undo' },
	redo: { press: ['Mod+Shift+Z', 'Mod+Y'], does: 'redo' },
	search: { press: SEARCH, does: 'text.search' },
} as const satisfies Record<string, Key>;

/** While the page is compared with another one of its texts. */
const COMPARED = {
	nextApart: { press: ['D'], does: 'compare.next' },
	beforeApart: { press: ['Shift+D'], does: 'compare.before' },
	take: { press: ['T'], does: 'compare.take' },
	compareFull: { press: ['Shift+F'], does: 'compare.full' },
} as const satisfies Record<string, Key>;

const TABLES = {
	largeTable: { press: ['Shift+T'], does: 'table.enlarge.this' },
} as const satisfies Record<string, Key>;

/** Named as what the stages of the viewer do. While the picture has the keyboard, the viewer hears them itself. */
export const ZOOM_KEYS = {
	zoomIn: { press: STAGE_KEYS.zoomIn.press, does: 'zoom.in' },
	zoomOut: { press: STAGE_KEYS.zoomOut.press, does: 'zoom.out' },
	fit: { press: STAGE_KEYS.fit.press, does: 'zoom.fit.about' },
	actualSize: { press: STAGE_KEYS.actual.press, does: 'zoom.actual' },
} as const satisfies Record<string, Key>;

/** On the open page, wherever the keyboard is but in a field, a menu or a dialog. */
export const PAGE_KEYS = {
	...PAGES,
	...TOOLS,
	...MARKS,
	...ZOOM_KEYS,
	...TEXT,
	...COMPARED,
	...TABLES,
};

/** In a table that has the window to itself, where also a letter that is typed goes into the chosen cell. */
export const TABLE_KEYS = {
	beside: {
		press: ['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown'],
		does: 'keys.cell.beside',
	},
	next: { press: ['Tab'], does: 'keys.cell.next' },
	before: { press: ['Shift+Tab'], does: 'keys.cell.before' },
	ends: { press: ['Home', 'End'], does: 'keys.cell.ends' },
	corners: { press: ['Mod+Home', 'Mod+End'], does: 'keys.cell.corners' },
	screens: { press: ['PageUp', 'PageDown'], does: 'keys.cell.screens' },
	write: { press: ['Enter', 'F2'], does: 'keys.cell.write' },
	empty: { press: ['Delete', 'Backspace'], does: 'keys.cell.empty' },
	more: {
		press: ['Shift+ArrowLeft', 'Shift+ArrowUp', 'Shift+ArrowRight', 'Shift+ArrowDown'],
		does: 'keys.cells.more',
	},
	moreFar: {
		press: [
			'Shift+Home',
			'Shift+End',
			'Shift+PageUp',
			'Shift+PageDown',
			'Mod+Shift+Home',
			'Mod+Shift+End',
		],
		does: 'keys.cells.far',
	},
	all: { press: ['Mod+A'], does: 'keys.cells.all' },
	unpick: { press: ['Escape'], does: 'keys.cells.unpick' },
	moveRight: { press: ['Alt+Shift+ArrowRight'], does: 'table.move.right' },
	moveLeft: { press: ['Alt+Shift+ArrowLeft'], does: 'table.move.left' },
	// The browser's own search would find a word too, but not the cell. In the field that this leads to it is the browser's.
	find: { press: ['Mod+F'], does: 'table.search' },
	// The list's own key for this, with Alt: letters write here.
	checkRow: { press: ['Alt+K'], does: 'table.row.right' },
} as const satisfies Record<string, Key>;

/** In the gallery, wherever the keyboard is but in a field, a menu or a dialog. */
export const GALLERY_KEYS = {
	beside: {
		press: ['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown'],
		does: 'keys.tile.beside',
	},
	ends: { press: ['Home', 'End'], does: 'keys.tile.ends' },
	screens: { press: ['PageUp', 'PageDown'], does: 'keys.cell.screens' },
	// The link that a page is here does this by itself.
	open: { press: ['Enter'], does: 'keys.tile.open' },
	pick: { press: ['Space'], does: 'keys.pick' },
	pickRow: { press: ['Shift+Space'], does: 'keys.pick.row' },
	pickAll: { press: ['Mod+A'], does: 'keys.pick.all' },
	unpick: { press: ['Escape'], does: 'keys.unpick' },
	search: { press: SEARCH, does: 'keys.search' },
	undo: { press: ['Mod+Z'], does: 'keys.replace.undo' },
	redo: { press: ['Mod+Shift+Z', 'Mod+Y'], does: 'keys.replace.redo' },
	larger: { press: STAGE_KEYS.zoomIn.press, does: 'keys.larger' },
	smaller: { press: STAGE_KEYS.zoomOut.press, does: 'keys.smaller' },
	fit: { press: STAGE_KEYS.fit.press, does: 'keys.fit' },
} as const satisfies Record<string, Key>;

/** On a chosen line in the list, where these do not turn the page. */
const ALONG_KEYS = {
	along: { press: ['ArrowRight'], does: 'keys.along' },
	words: { press: ['Shift+ArrowRight'], does: 'keys.along.words' },
} as const satisfies Record<string, Key>;

/** On the page that searches all volumes. */
export const SEARCH_ALL_KEYS = {
	search: { press: SEARCH, does: 'keys.search.all' },
} as const satisfies Record<string, Key>;

/** In the field that searches the page. */
export const SEARCH_KEYS = {
	next: { press: ['Enter'], does: 'keys.find.next' },
	before: { press: ['Shift+Enter'], does: 'keys.find.before' },
} as const satisfies Record<string, Key>;

/** In a line that is being corrected. */
export const EDIT_KEYS = {
	save: { press: ['Enter'], does: 'save' },
	next: { press: ['Tab'], does: 'keys.save.next' },
	before: { press: ['Shift+Tab'], does: 'keys.save.before' },
	leave: { press: ['Escape'], does: 'keys.save.not' },
	divide: { press: ['Shift+Enter'], does: 'line.new' },
	join: { press: ['Backspace'], does: 'keys.line.join' },
	other: { press: ['Alt+ArrowDown'], does: 'word.others.key' },
} as const satisfies Record<string, Key>;

export const EVERYWHERE = {
	goTo: { press: ['Mod+K'], does: 'goto.about' },
	sheet: { press: ['?'], does: 'keys.title' },
} as const satisfies Record<string, Key>;

/** While the kinds of tag stand open and words are chosen: `TagTools.svelte` hears them before the page does. */
const TAG_KEYS = {
	kind: { press: ['1', '2', '3'], does: 'keys.tag' },
} as const satisfies Record<string, Key>;

/** While a person is shown round. They are not in the list of all keys: the tour says them itself. */
export const TOUR_KEYS = {
	next: { press: ['N'], does: 'tour.next' },
	end: { press: ['Escape'], does: 'tour.end' },
} as const satisfies Record<string, Key>;

/** In the desktop app's window, wherever the keyboard is. In a browser they are the browser's. */
export const WINDOW_KEYS = {
	larger: { press: ['Mod++', 'Mod+='], does: 'keys.window.larger' },
	smaller: { press: ['Mod+-'], does: 'keys.window.smaller' },
	usual: { press: ['Mod+0'], does: 'keys.window.usual' },
} as const satisfies Record<string, Key>;

/** All of them, as they are listed. The picture's own are the viewer's. */
export const KEY_GROUPS: readonly {
	heading: TranslationKey;
	keys: Readonly<Record<string, Key>>;
}[] = [
	{ heading: 'pager.label', keys: PAGES },
	{ heading: 'tools.label', keys: TOOLS },
	{ heading: 'tools.marks', keys: MARKS },
	{
		heading: 'zoom.controls',
		keys: { ...ZOOM_KEYS, pan: { ...STAGE_KEYS.pan, does: 'keys.pan' } },
	},
	{ heading: 'text.title', keys: { ...TEXT, ...TAG_KEYS, ...ALONG_KEYS, ...SEARCH_KEYS } },
	{ heading: 'keys.editing', keys: EDIT_KEYS },
	{ heading: 'compare', keys: COMPARED },
	{ heading: 'keys.table', keys: { ...TABLES, ...TABLE_KEYS } },
	{ heading: 'keys.pages', keys: GALLERY_KEYS },
	{ heading: 'nav.search', keys: SEARCH_ALL_KEYS },
	{ heading: 'keys.everywhere', keys: isTauri() ? { ...EVERYWHERE, ...WINDOW_KEYS } : EVERYWHERE },
];

/** Which of the table's keys was pressed. Where two fit, the later one is meant: Ctrl+Shift+Z is Ctrl+Z with Shift. */
export const keyIn = <Name extends string>(
	table: Readonly<Record<Name, Key>>,
	event: KeyboardEvent,
): Name | undefined =>
	(Object.keys(table) as Name[]).findLast((name) => pressed(event, table[name]));

/** The first way to press it, as `aria-keyshortcuts` has it, for the control that does the same. */
export const keyOf = ({ press: [first], does }: Key): string => ariaKeys({ press: [first], does });

const FIELD = 'input, textarea, select, [contenteditable]';
/** What lies over the page while it is open. */
const LAYER = '[role=dialog], [role=alertdialog], [role=menu]';

/** Whether every key belongs to what has the keyboard: a field, a dialog or a menu. */
export const takesKeys = (target: EventTarget | null): boolean =>
	target instanceof Element && target.closest(`${FIELD}, ${LAYER}`) !== null;

/** Whether a dialog or a menu lies over the page, which Escape is for then. */
export const isCovered = (): boolean => document.querySelector(LAYER) !== null;
