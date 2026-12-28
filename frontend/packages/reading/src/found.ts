/** The blocks of an answer, as each form of writing them finds them. */
import type { Size } from '@ra-atr/document';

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

/**
 * The box around all that the numbers say, which count up to `of` across a page, or are pixels of a picture of that size;
 * null for too few of them, or where the size is not known.
 */
export function boxOf(numbers: readonly number[], of: number | Size | undefined): Box | null {
	if (numbers.length < 4 || !of) return null;
	const { width, height } = typeof of === 'number' ? { width: of, height: of } : of;
	const [x, y] = [0, 1].map((side) => numbers.filter((_, i) => i % 2 === side)) as [
		number[],
		number[],
	];
	const share = (value: number, all: number) => Math.min(1, Math.max(0, value / all));
	return [
		share(Math.min(...x), width),
		share(Math.min(...y), height),
		share(Math.max(...x), width),
		share(Math.max(...y), height),
	];
}
