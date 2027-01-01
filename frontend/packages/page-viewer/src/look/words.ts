/** What the menu with the marks says, and the choice of a colour. */
import type { Locale } from '@ra-atr/document';
import type { Marks } from './shown.ts';

export interface LookWords {
	/** The button that opens the menu, and what is in it. */
	readonly layers: string;
	readonly layersAre: string;
	readonly names: Readonly<Record<Marks, string>>;
	/** What is drawn of each. */
	readonly about: Readonly<Record<Marks, string>>;
	/** That there is nothing of it to draw on this page: in short, and why. */
	readonly unknown: string;
	readonly none: Readonly<Partial<Record<Marks, string>>>;
	/** Of the lines, which have no look of their own. */
	readonly asRegions: string;
	/** What a search has found, and where that is drawn. */
	readonly found: string;
	readonly foundAre: string;
	/** The list of the kinds of region. */
	readonly kinds: string;
	readonly colour: string;
	readonly outline: string;
	readonly fill: string;
	readonly reset: string;
	/** Each region in the colour of its kind. */
	readonly byKind: string;
	/** A kind in the colour that it was given. */
	readonly asDesigned: string;
	readonly colours: Readonly<Record<ColourName, string>>;
	/** The palette: how strong and how bright the colour is. */
	readonly palette: string;
	readonly hue: string;
	/** The field with the colour as it is written. */
	readonly code: string;
	/** The swatch that opens the palette. */
	readonly free: string;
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
		layers: 'Layers',
		layersAre: 'What is drawn over the page',
		names: { regions: 'Regions', lines: 'Lines', words: 'Words', attention: 'Attention' },
		about: {
			regions: 'A frame round every region',
			lines: 'Every line, where it was found',
			words: 'A box round every word',
			attention: 'Where the model looked while it wrote the text',
		},
		unknown: 'not known for this page',
		none: {
			words: 'Where the words of this page stand is not known',
			attention:
				'Where the model looked is not known for this page. Swemotron-HTR and Nemotron say it, and servers that are set up to',
		},
		asRegions: 'drawn like the regions',
		found: 'Found',
		foundAre: 'What a search has found, on the page and in the text',
		kinds: 'Kinds of region',
		colour: 'colour',
		outline: 'Outline',
		fill: 'Fill',
		reset: 'Reset',
		byKind: 'By kind',
		asDesigned: 'Its usual colour',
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
		free: 'Any colour',
		keep: 'Keep this colour',
		drop: (colour) => `Remove ${colour}`,
	},
	sv: {
		layers: 'Lager',
		layersAre: 'Det som ritas över sidan',
		names: { regions: 'Regioner', lines: 'Rader', words: 'Ord', attention: 'Attention' },
		about: {
			regions: 'En ram runt varje region',
			lines: 'Varje rad, där den hittades',
			words: 'En ruta runt varje ord',
			attention: 'Där modellen tittade när den skrev texten',
		},
		unknown: 'inte känt för sidan',
		none: {
			words: 'Var sidans ord står är inte känt',
			attention:
				'Var modellen tittade är inte känt för sidan. Swemotron-HTR och Nemotron säger det, och servrar som är inställda för det',
		},
		asRegions: 'ritas som regionerna',
		found: 'Träffar',
		foundAre: 'Det som en sökning har hittat, på sidan och i texten',
		kinds: 'Typer av region',
		colour: 'färg',
		outline: 'Kontur',
		fill: 'Fyllning',
		reset: 'Återställ',
		byKind: 'Efter typ',
		asDesigned: 'Dess vanliga färg',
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
		free: 'Valfri färg',
		keep: 'Spara färgen',
		drop: (colour) => `Ta bort ${colour}`,
	},
};
