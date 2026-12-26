/** The blocks of an answer, as each form of writing them finds them. */

/** [x1, y1, x2, y2], as fractions of the picture. */
export type Box = [number, number, number, number];

/** A block's text as the model wrote it, and where in the answer each of its characters stands. */
export interface Body {
	text: string;
	placeOf: (at: number) => number;
}

export interface Found {
	/** What it is (Text, Title, Table, ...); null while the model has not said it. */
	cls: string | null;
	/** Null while the model has not said it, and where it never does. */
	box: Box | null;
	/** Its top-left corner, while no more is known of its place. */
	start?: [number, number];
	/** The model is still writing it, or did not end it. */
	isOpen: boolean;
	body: Body;
}
