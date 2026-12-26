import { SAY } from './tips.ts';

export { default as Tips } from './tips.svelte';

/**
 * What there is to say of an element beyond its name, for its tip and for a screen reader: `<button {...tip(text)}>`.
 * `aria-description` is of ARIA 1.3, which Svelte's own types do not have yet.
 */
export const tip = (text: string | null | undefined): Record<string, string | undefined> => ({
	'aria-description': text || undefined,
});

/** Show an element's tip at once, as when it has just got something to say. It goes when the keyboard leaves it. */
export const showTip = (element: Element): void => {
	element.dispatchEvent(new CustomEvent(SAY, { bubbles: true }));
};
