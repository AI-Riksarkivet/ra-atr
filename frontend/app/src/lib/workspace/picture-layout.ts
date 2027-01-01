/** How the pictures of a volume, or of all, stand side by side: in as many columns as fit, or in fewer that are larger. */

/** All in rem. A card is no narrower: what it shows and "Similar" stand beside each other in it. */
const NARROWEST = 14.5;
const GAP = 0.75;
/** What a picture has in the narrowest card. */
const USUAL = 11;

export interface PictureLayout {
	columns: number;
	/** The numbers of columns that fit. */
	choices: number[];
	/** So high is the room of each picture, in rem. */
	high: number;
}

/** In `width` rem. `asked` was chosen, perhaps in a wider window; null: the app chooses. */
export function pictureLayout(width: number, asked: number | null): PictureLayout {
	const most = Math.max(1, Math.floor((width - GAP) / (NARROWEST + GAP)));
	const columns = Math.min(asked ?? most, most);
	const card = (width - (columns + 1) * GAP) / columns;
	return {
		columns,
		choices: Array.from({ length: most }, (_, i) => i + 1),
		high: columns === most ? USUAL : (card * USUAL) / NARROWEST,
	};
}
