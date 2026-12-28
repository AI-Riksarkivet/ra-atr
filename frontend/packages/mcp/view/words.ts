/** What the app in the chat says. */
import type { FormatId, Locale } from '@ra-atr/document';
import type { StageWording } from '@ra-atr/page-viewer';
import type { Marks } from '@ra-atr/page-viewer/light';

export interface Words {
	title: string;
	drop: string;
	dropping: string;
	kinds: string;
	noPicture(name: string): string;
	archive: string;
	reference: string;
	scan: string;
	read: string;
	/** Where the chat lets an app ask for nothing itself. */
	askInChat: string;
	reading: string;
	written(characters: number): string;
	stop: string;
	tryAgain: string;
	another: string;
	/** From there back to the page that is open. */
	back: string;
	close: string;
	failed: string;
	/** The chat did not pass the question on, or not the answer. */
	noAnswer: string;
	scanNumber(n: number): string;
	before: string;
	after: string;
	/** Of an opening's two pages: which of them is shown. */
	sides: string;
	left: string;
	right: string;
	/** Of the other half of the scan. */
	notRead: string;
	readBy(model: string): string;
	unsure(some: number, all: number): string;
	unknown: string;
	breaksOff: string;
	noText: string;
	/** Of a model that does not say where it reads. */
	placeless: string;
	text: string;
	lines(n: number): string;
	/** What the figures beside the text are. */
	confidence: string;
	aboutConfidence: string;
	/** Before the figure of a whole region. */
	average: string;
	sure(percent: number): string;
	/** What is drawn over the page. */
	marks: string;
	mark: Readonly<Record<Marks, string>>;
	/** Nothing is drawn over it, and all of it again. */
	bare: string;
	notBare: string;
	search: string;
	clear: string;
	/** Which of the places where it stands the person is at. */
	place(n: number, all: number): string;
	placeBefore: string;
	nextPlace: string;
	notFound(query: string): string;
	/** Nor any word like it. */
	notLike(query: string): string;
	/** How to search. */
	searchHow: string;
	/** To look for words that are like it, what these are, and to leave them out again. */
	similar: string;
	aboutSimilar: string;
	withoutSimilar: string;
	/** What a person points at, and that it is told to the chat's model. */
	line(n: number): string;
	row: string;
	region(n: number): string;
	quoted(text: string): string;
	markedText: string;
	goesAlong(what: string): string;
	aboutGoing(withPicture: boolean): string;
	letGo: string;
	/** The chat's assistant has something shown. */
	byAssistant: string;
	save: string;
	formats: Readonly<Record<FormatId, string>>;
	copy: string;
	copied: string;
	notCopied: string;
	notSaved: string;
	larger: string;
	smaller: string;
	noImage: string;
	stage: StageWording;
}

const XML_AND_CO = {
	docx: 'Word',
	xlsx: 'Excel',
	md: 'Markdown',
	alto: 'ALTO',
	page: 'PAGE XML',
	hocr: 'hOCR',
	tei: 'TEI',
	json: 'JSON',
};

export const WORDS: Readonly<Record<Locale, Words>> = {
	en: {
		title: 'Read a page',
		drop: 'Drop a picture of a page here, or click to choose',
		dropping: 'Let go to read it',
		kinds: 'JPEG, PNG or WebP. A copied picture can be pasted.',
		noPicture: (name) => `“${name}” is no picture that this browser can show.`,
		archive: 'From Riksarkivet',
		reference: 'Image ID or reference code',
		scan: 'Scan',
		read: 'Read',
		askInChat: 'Ask in the chat for a page to be read: by its image ID, such as A0065848_00010.',
		reading: 'Reading',
		written: (n) => `${n.toLocaleString('en')} characters so far`,
		stop: 'Stop',
		tryAgain: 'Try again',
		another: 'Read another page',
		back: 'Back to the page',
		close: 'Close',
		failed: 'It could not be read',
		noAnswer: 'The chat did not bring an answer. Try again in a while.',
		scanNumber: (n) => `Scan ${n}`,
		before: 'Read the scan before',
		after: 'Read the next scan',
		sides: 'Which page',
		left: 'Left page',
		right: 'Right page',
		notRead: 'The other page was not read.',
		readBy: (model) => `Read by ${model}`,
		unsure: (some, all) =>
			some === 0 ? 'sure of every word' : `unsure of ${some} of ${all} words`,
		unknown: 'this server does not say how sure it is',
		breaksOff: 'The text breaks off before the end of the page.',
		noText: 'The model found no text on this page.',
		placeless:
			'The model did not say where on the page its text stands, so the picture shows no boxes for it.',
		text: 'The text',
		lines: (n) => (n === 1 ? '1 line' : `${n} lines`),
		confidence: 'Confidence',
		aboutConfidence:
			'How sure the model was of what it read. A line has the average of its words, a region the average of all its words. That is the model’s own opinion, not a measured error rate.',
		average: 'average',
		sure: (percent) => `The model was ${percent} % sure`,
		marks: 'What is drawn over the page',
		mark: {
			regions: 'Regions',
			lines: 'Lines',
			words: 'Words',
			attention: 'Attention: where the model looked while it wrote each word',
		},
		bare: 'Hide the marks',
		notBare: 'Show the marks',
		search: 'Search in the text',
		clear: 'Clear the search',
		place: (n, all) => `${n} of ${all}`,
		placeBefore: 'The place before',
		nextPlace: 'The next place',
		notFound: (query) => `“${query}” is not in the text`,
		notLike: (query) => `Nothing like “${query}” is in the text`,
		searchHow:
			'Old spellings are found too: kvarn finds qwarn. In quotation marks, "kvarn" finds only that. kvarn | bro finds either, and kvarn~ similar words as well.',
		similar: 'Look for similar words too',
		aboutSimilar:
			'Similar words count too, as the model may have misread a letter. Most of these are other words.',
		withoutSimilar: 'Without similar words',
		line: (n) => `Line ${n}`,
		row: 'The row',
		region: (n) => `Region ${n}`,
		quoted: (text) => `“${text}”`,
		markedText: 'The marked text',
		goesAlong: (what) => `${what} goes with your next message`,
		aboutGoing: (withPicture) =>
			withPicture
				? 'The chat’s model gets the text and a picture of the place, so you can ask about it.'
				: 'The chat’s model gets the text, so you can ask about it.',
		letGo: 'Do not send it along',
		byAssistant: 'Shown by the chat’s assistant',
		save: 'Save as',
		formats: {
			...XML_AND_CO,
			txt: 'Plain text',
			pdf: 'Searchable PDF',
			tables: 'Tables (CSV)',
			csv: 'Lines (CSV)',
		},
		copy: 'Copy the text',
		copied: 'Copied',
		notCopied: 'It could not be copied',
		notSaved: 'Not saved',
		larger: 'Full screen',
		smaller: 'Back to the chat',
		noImage: 'The picture could not be fetched.',
		stage: {
			viewer: 'image viewer',
			failed: 'The page cannot be shown',
			fetching: 'Fetching the picture',
			opening: 'Opening the picture',
			tryAgain: 'Try again',
			drawnWithGpu: 'Drawn by the graphics card',
			shownSmaller: (drawn, full) =>
				`Shown at ${drawn} of ${full}: the graphics card takes no larger picture`,
			zoom: {
				controls: 'Zoom',
				level: 'Zoom level',
				out: 'Zoom out',
				in: 'Zoom in',
				fit: 'Fit the page',
				actual: 'The picture’s own size',
			},
		},
	},
	sv: {
		title: 'Läs en sida',
		drop: 'Släpp en bild av en sida här, eller klicka för att välja',
		dropping: 'Släpp för att läsa den',
		kinds: 'JPEG, PNG eller WebP. En kopierad bild går att klistra in.',
		noPicture: (name) => `”${name}” är ingen bild som webbläsaren kan visa.`,
		archive: 'Från Riksarkivet',
		reference: 'Bild-ID eller referenskod',
		scan: 'Bild',
		read: 'Läs',
		askInChat: 'Be i chatten om att få en sida läst: med dess bild-ID, som A0065848_00010.',
		reading: 'Läser',
		written: (n) => `${n.toLocaleString('sv')} tecken hittills`,
		stop: 'Stoppa',
		tryAgain: 'Försök igen',
		another: 'Läs en annan sida',
		back: 'Tillbaka till sidan',
		close: 'Stäng',
		failed: 'Den gick inte att läsa',
		noAnswer: 'Chatten kom inte med något svar. Försök igen om en stund.',
		scanNumber: (n) => `Bild ${n}`,
		before: 'Läs föregående bild',
		after: 'Läs nästa bild',
		sides: 'Vilken sida',
		left: 'Vänster sida',
		right: 'Höger sida',
		notRead: 'Den andra sidan är inte läst.',
		readBy: (model) => `Läst av ${model}`,
		unsure: (some, all) => (some === 0 ? 'säker på varje ord' : `osäker på ${some} av ${all} ord`),
		unknown: 'servern säger inte hur säker den är',
		breaksOff: 'Texten bryts innan sidan är slut.',
		noText: 'Modellen hittade ingen text på sidan.',
		placeless: 'Modellen sa inte var på sidan texten står, så bilden visar inga rutor för den.',
		text: 'Texten',
		lines: (n) => (n === 1 ? '1 rad' : `${n} rader`),
		confidence: 'Konfidens',
		aboutConfidence:
			'Hur säker modellen var på det den läste. En rad har genomsnittet av sina ord, en region genomsnittet av alla sina ord. Det är modellens egen uppfattning, inte en uppmätt felfrekvens.',
		average: 'snitt',
		sure: (percent) => `Modellen var ${percent} % säker`,
		marks: 'Det som ritas över sidan',
		mark: {
			regions: 'Regioner',
			lines: 'Rader',
			words: 'Ord',
			attention: 'Attention: var modellen tittade när den skrev varje ord',
		},
		bare: 'Dölj markeringarna',
		notBare: 'Visa markeringarna',
		search: 'Sök i texten',
		clear: 'Rensa sökningen',
		place: (n, all) => `${n} av ${all}`,
		placeBefore: 'Föregående ställe',
		nextPlace: 'Nästa ställe',
		notFound: (query) => `”${query}” finns inte i texten`,
		notLike: (query) => `Inget som liknar ”${query}” finns i texten`,
		searchHow:
			'Gammal stavning hittas också: kvarn hittar qwarn. Inom citattecken hittar "kvarn" bara det. kvarn | bro hittar båda, och kvarn~ även liknande ord.',
		similar: 'Sök även efter liknande ord',
		aboutSimilar:
			'Liknande ord räknas också, eftersom modellen kan ha läst fel på en bokstav. De flesta av dem är andra ord.',
		withoutSimilar: 'Utan liknande ord',
		line: (n) => `Rad ${n}`,
		row: 'Raden',
		region: (n) => `Region ${n}`,
		quoted: (text) => `”${text}”`,
		markedText: 'Den markerade texten',
		goesAlong: (what) => `${what} följer med ditt nästa meddelande`,
		aboutGoing: (withPicture) =>
			withPicture
				? 'Chattens modell får texten och en bild av stället, så att du kan fråga om det.'
				: 'Chattens modell får texten, så att du kan fråga om den.',
		letGo: 'Skicka inte med',
		byAssistant: 'Visas av chattens assistent',
		save: 'Spara som',
		formats: {
			...XML_AND_CO,
			txt: 'Ren text',
			pdf: 'Sökbar PDF',
			tables: 'Tabeller (CSV)',
			csv: 'Rader (CSV)',
		},
		copy: 'Kopiera texten',
		copied: 'Kopierat',
		notCopied: 'Det gick inte att kopiera',
		notSaved: 'Inte sparat',
		larger: 'Helskärm',
		smaller: 'Tillbaka till chatten',
		noImage: 'Bilden gick inte att hämta.',
		stage: {
			viewer: 'bildvisare',
			failed: 'Sidan kan inte visas',
			fetching: 'Hämtar bilden',
			opening: 'Öppnar bilden',
			tryAgain: 'Försök igen',
			drawnWithGpu: 'Ritas av grafikkortet',
			shownSmaller: (drawn, full) =>
				`Visas i ${drawn} av ${full}: grafikkortet tar ingen större bild`,
			zoom: {
				controls: 'Zoom',
				level: 'Zoomnivå',
				out: 'Zooma ut',
				in: 'Zooma in',
				fit: 'Hela sidan',
				actual: 'Bildens egen storlek',
			},
		},
	},
};

/** The language to speak for a chat's `sv-SE`: English for any that the app has no words in. */
export const localeFor = (tag: string | undefined): Locale =>
	tag?.toLowerCase().split('-')[0] === 'sv' ? 'sv' : 'en';
