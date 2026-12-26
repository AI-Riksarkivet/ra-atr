/** What the panel for the marks' colours says. */
import type { Locale } from '@ra-atr/document';

export interface LookWords {
	/** The button that opens it. */
	readonly look: string;
	/** The list of what has a colour. */
	readonly lookOf: string;
	readonly regions: string;
	readonly words: string;
	readonly hide: (kind: string) => string;
	readonly outline: string;
	readonly fill: string;
	/** Where the model looked. */
	readonly glow: string;
	readonly reset: string;
	/** Each region in the colour of its kind. */
	readonly byKind: string;
	readonly colours: Readonly<Record<ColourName, string>>;
	/** The palette: how strong and how bright the colour is. */
	readonly palette: string;
	readonly hue: string;
	/** The field with the colour as it is written. */
	readonly code: string;
	/** Keep the colour among the swatches. */
	readonly keep: string;
	/** Take a colour that was kept out of them. */
	readonly drop: (colour: string) => string;
}

/** The colours that are offered, in their order. */
export type ColourName =
	| 'red'
	| 'orange'
	| 'amber'
	| 'ochre'
	| 'green'
	| 'teal'
	| 'cyan'
	| 'violet'
	| 'magenta'
	| 'black'
	| 'white';

export const LOOK_WORDS: Readonly<Record<Locale, LookWords>> = {
	en: {
		look: 'Colours of the marks',
		lookOf: 'What has a colour',
		regions: 'Regions and lines',
		words: 'Words and finds',
		hide: (kind) => `${kind}: hide on the page`,
		outline: 'Outline',
		fill: 'Fill',
		glow: 'Attention',
		reset: 'Reset',
		byKind: 'By kind',
		colours: {
			red: 'Red',
			orange: 'Orange',
			amber: 'Amber',
			ochre: 'Ochre',
			green: 'Green',
			teal: 'Teal',
			cyan: 'Cyan',
			violet: 'Violet',
			magenta: 'Magenta',
			black: 'Black',
			white: 'White',
		},
		palette: 'strength and brightness',
		hue: 'hue',
		code: 'colour code',
		keep: 'Keep this colour',
		drop: (colour) => `Remove ${colour}`,
	},
	sv: {
		look: 'Markeringarnas färger',
		lookOf: 'Det som har en färg',
		regions: 'Regioner och rader',
		words: 'Ord och träffar',
		hide: (kind) => `${kind}: dölj på sidan`,
		outline: 'Kontur',
		fill: 'Fyllning',
		glow: 'Attention',
		reset: 'Återställ',
		byKind: 'Efter typ',
		colours: {
			red: 'Röd',
			orange: 'Orange',
			amber: 'Bärnsten',
			ochre: 'Ockra',
			green: 'Grön',
			teal: 'Blågrön',
			cyan: 'Cyan',
			violet: 'Violett',
			magenta: 'Magenta',
			black: 'Svart',
			white: 'Vit',
		},
		palette: 'mättnad och ljushet',
		hue: 'kulör',
		code: 'färgkod',
		keep: 'Spara färgen',
		drop: (colour) => `Ta bort ${colour}`,
	},
};
