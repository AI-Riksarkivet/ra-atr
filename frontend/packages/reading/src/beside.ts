/**
 * Writing that no word of the reading stands on, also beside other text: a note in the margin, a slip that lies on the
 * page, or one of two columns. `skipped.ts` goes by the height of the page, and at the height of such a passage the words
 * beside it stand.
 *
 * The picture's ink is found against the brightness round it. Left out are the black border of a film, ruled lines,
 * specks, flourishes, and ink much paler than that of the words that were read: it shines through from the back. The
 * strokes outside the read lines are joined along the line, and what then has the size of a line of writing is counted in
 * letters of the page's own size. The rule and its limits are those with which the archive's pages were read.
 */
import type { Rect } from '@ra-atr/document';
import { shrink, type Gray } from './word-places/ink.ts';
import { median } from './word-places/strip.ts';

/** A line that was read: its text, and the box round its words in shares of the page. */
export interface ReadLine extends Rect {
	text: string;
}

/** Writing without a word: its box in shares of the page, and how many letters would fill it. */
export interface Passage extends Rect {
	letters: number;
}

/** The picture's longer side is made so long. */
const LONG = 1024;
/** A wide area darker than this is film. */
const FILM = 70;
/** Ink is so much darker than the mean of the window round it. */
const [WINDOW, DARKER] = [31, 12];
/** Ink that runs straight for longer is a ruled line. */
const RULE = 80;
/** Fewer pixels are a speck. */
const SPECK = 6;
/** Ink with less than this share of the read ink's contrast shines through. */
const PALE = 0.55;
/** A letter's width and the way from line to line, as shares of the page, where too few lines tell them. */
const [LETTER, STEP] = [0.012, 0.025];
/** A stroke belongs to a line with this share of it in the line's box. */
const OWN = 0.3;
/** A stroke higher than a line that fills less of its box is a flourish. */
const SPARSE = 0.15;
/** Letters this far apart, as a share of the page's width, stand in one line. */
const JOIN = 0.025;
/** What is so many times higher than wide is the edge of a leaf below. */
const NARROW = 2.5;
/** Strokes that a letter shows for every pixel from one line to the next. */
const STROKES = 0.6;
/** Passages with at most this share of the page's height between them stand together. */
const TOGETHER = 0.03;
/** From so many letters on a passage is worth being read. */
const LEAST = 45;
/** What is left round a passage, as shares of the page's width and height. */
export const AROUND = { x: 0.03, y: 0.02 };

/** The parts of the page to be read by themselves, in shares of it. */
export function leftBeside(page: Gray, lines: readonly ReadLine[]): Passage[] {
	const small = shrink(page, Math.min(1, LONG / Math.max(page.width, page.height)));
	const measure = { letter: letterWidth(lines), step: lineStep(lines) };
	const found = passagesIn(outside(small, lines, measure.step), small, measure);
	return together(found)
		.map((group) => ({ group, letters: group.reduce((sum, { letters }) => sum + letters, 0) }))
		.filter(({ letters }) => letters >= LEAST)
		.map(({ group, letters }) => {
			const x = Math.max(0, Math.min(...group.map(({ x }) => x)) - AROUND.x);
			const y = Math.max(0, Math.min(...group.map(({ y }) => y)) - AROUND.y);
			const right = Math.min(1, Math.max(...group.map(({ x, w }) => x + w)) + AROUND.x);
			const bottom = Math.min(1, Math.max(...group.map(({ y, h }) => y + h)) + AROUND.y);
			return { x, y, w: right - x, h: bottom - y, letters };
		});
}

function letterWidth(lines: readonly ReadLine[]): number {
	const widths = lines.flatMap(({ text, w }) => (text.length >= 8 && w > 0 ? w / text.length : []));
	return widths.length > 0 ? Math.min(0.04, Math.max(0.004, median(widths))) : LETTER;
}

function lineStep(lines: readonly ReadLine[]): number {
	const middles = lines.map(({ y, h }) => y + h / 2);
	const steps = middles
		.slice(1)
		.map((at, i) => at - middles[i]!)
		.filter((step) => step > 0.008 && step < 0.08);
	return steps.length >= 3 ? median(steps) : STEP;
}

/** The ink that belongs to no read line and is as dark as theirs. */
function outside(page: Gray, lines: readonly ReadLine[], step: number): Uint8Array {
	const { width, height } = page;
	const round = boxMean(page.data, width, height, WINDOW);
	const ink = inkIn(page, round);
	const near = covered(lines, page, 0.004);
	const far = covered(lines, page, 0.5 * step);
	const { labels, parts } = partsOf(ink, width, height);
	const [inside, dark] = [new Float64Array(parts.length), new Float64Array(parts.length)];
	for (let i = 0; i < labels.length; i++) {
		const label = labels[i]!;
		if (label === 0) continue;
		inside[label]! += near[i]!;
		dark[label]! += Math.max(0, round[i]! - page.data[i]!);
	}
	/** 0: no letter, 1: of a read line, 2: loose. */
	const kinds = parts.map(({ area, w, h }, label) => {
		const isFlourish = h > 1.5 * step * height && area < SPARSE * h * w;
		if (label === 0 || area < SPECK || isFlourish) return 0;
		return inside[label]! / area >= OWN ? 1 : 2;
	});
	let [read, contrast] = [0, 0];
	kinds.forEach((kind, label) => {
		if (kind !== 1) return;
		read += parts[label]!.area;
		contrast += dark[label]!;
	});
	const floor = read > 0 ? (PALE * contrast) / read : 0;
	// Strokes of two lines often touch: of a long tangle everything counts that is far from what was read.
	return Uint8Array.from(labels, (label, i) => {
		if (kinds[label] === 1) return far[i] ? 0 : 1;
		return kinds[label] === 2 && dark[label]! / parts[label]!.area >= floor ? 1 : 0;
	});
}

/** The ink of letters: darker than what is round it, without the film and the ruled lines. */
function inkIn(page: Gray, round: Uint8Array): Uint8Array {
	const { data, width, height } = page;
	const film = filmIn(page);
	const ink = data.map((value, i) => (value < round[i]! - DARKER && !film[i] ? 1 : 0));
	for (const across of [false, true]) {
		const ruled = new Uint8Array(ink.length);
		const [rows, length, next, down] = across
			? [height, width, 1, width]
			: [width, height, width, 1];
		for (let row = 0; row < rows; row++)
			for (let i = 0, run = 0; i <= length; i++) {
				if (i < length && ink[row * down + i * next]) run++;
				else {
					if (run >= RULE) for (let n = i - run; n < i; n++) ruled[row * down + n * next] = 1;
					run = 0;
				}
			}
		const wide = spread(ruled, width, height, [3, 3], 1);
		for (let i = 0; i < ink.length; i++) if (wide[i]) ink[i] = 0;
	}
	return ink;
}

/** The black border of a film: dark areas that reach the picture's edge, with a margin. */
function filmIn(page: Gray): Uint8Array {
	const { width: w, height: h, data } = shrink(page, 0.25);
	const dark = boxMean(data, w, h, 7).map((value) => (value < FILM ? 1 : 0));
	const { labels, parts } = partsOf(dark, w, h);
	const atEdge = parts.map(
		(part) => part.x === 0 || part.y === 0 || part.x + part.w === w || part.y + part.h === h,
	);
	const film = spread(
		Uint8Array.from(labels, (label) => (label > 0 && atEdge[label] ? 1 : 0)),
		w,
		h,
		[5, 5],
		1,
	);
	const { width, height } = page;
	return Uint8Array.from({ length: width * height }, (_, i) => {
		const x = Math.min(w - 1, Math.floor(((i % width) * w) / width));
		const y = Math.min(h - 1, Math.floor((Math.floor(i / width) * h) / height));
		return film[y * w + x]!;
	});
}

/** Where the read lines stand, each a little wider than its words, and higher by a share of the page. */
function covered(lines: readonly ReadLine[], { width, height }: Gray, margin: number): Uint8Array {
	const mask = new Uint8Array(width * height);
	for (const { x, y, w, h } of lines) {
		const [left, right] = [Math.trunc((x - 0.02) * width), Math.trunc((x + w + 0.02) * width)];
		const [top, bottom] = [
			Math.trunc((y - margin) * height),
			Math.trunc((y + h + margin) * height),
		];
		for (let row = Math.max(0, top); row <= Math.min(height - 1, bottom); row++)
			mask.fill(
				1,
				row * width + Math.max(0, left),
				row * width + Math.min(width, Math.max(0, right) + 1),
			);
	}
	return mask;
}

/**
 * Ink joined along the line where it then has the size of a line of writing or more. Its letters are counted by the paper
 * that it fills and by its strokes, and the smaller number holds: a flourish fills much paper with few strokes.
 */
function passagesIn(
	ink: Uint8Array,
	{ width, height }: Gray,
	{ letter, step }: { letter: number; step: number },
): Passage[] {
	const size: [number, number] = [Math.round(JOIN * width), 3];
	const joined = spread(spread(ink, width, height, size, 1), width, height, size, 0);
	const { labels, parts } = partsOf(joined, width, height);
	return parts.flatMap(({ x, y, w, h, area }, label) => {
		if (label === 0 || w < 0.05 * width || h < 0.006 * height || h > NARROW * w) return [];
		if (area < 0.35 * w * Math.min(h, step * height)) return [];
		let [filled, strokes] = [0, 0];
		for (let row = y; row < y + h; row++)
			for (let column = x, before = false; column < x + w; column++) {
				const i = row * width + column;
				const is = ink[i] === 1 && labels[i] === label;
				if (is) filled++;
				if (is && !before) strokes++;
				before = is;
			}
		if (filled > 0.6 * area) return [];
		const byArea = area / (0.6 * step * height) / width / letter;
		const byStrokes = strokes / (STROKES * step * height);
		const box = { x: x / width, y: y / height, w: w / width, h: h / height };
		return [{ ...box, letters: Math.min(byArea, byStrokes) }];
	});
}

/** The passages that stand one under the other, or beside each other at the same height, with little between. */
function together(passages: readonly Passage[]): Passage[][] {
	const isNear = (one: Passage, other: Passage) =>
		one.y - (other.y + other.h) <= TOGETHER && one.x < other.x + other.w && other.x < one.x + one.w;
	let groups: Passage[][] = [];
	for (const passage of passages.toSorted((a, b) => a.y - b.y)) {
		const near = groups.filter((group) => group.some((other) => isNear(passage, other)));
		groups = [...groups.filter((group) => !near.includes(group)), [passage, ...near.flat()]];
	}
	return groups;
}

/** The mean of the square window round each pixel; beyond the edges the picture is seen as in a mirror. */
function boxMean(data: Uint8Array, width: number, height: number, window: number): Uint8Array {
	const reach = window >> 1;
	const mirrored = (i: number, length: number) => {
		const at = Math.abs(i);
		return Math.max(0, at < length ? at : 2 * length - 2 - at);
	};
	const across = new Float64Array(data.length);
	for (let y = 0; y < height; y++) {
		const row = y * width;
		let sum = 0;
		for (let i = -reach; i <= reach; i++) sum += data[row + mirrored(i, width)]!;
		for (let x = 0; x < width; x++) {
			across[row + x] = sum;
			sum += data[row + mirrored(x + reach + 1, width)]! - data[row + mirrored(x - reach, width)]!;
		}
	}
	const means = new Uint8Array(data.length);
	const sums = new Float64Array(width);
	const add = (y: number, by: number) => {
		const row = mirrored(y, height) * width;
		for (let x = 0; x < width; x++) sums[x]! += by * across[row + x]!;
	};
	for (let i = -reach; i <= reach; i++) add(i, 1);
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) means[y * width + x] = Math.round(sums[x]! / window ** 2);
		add(y + reach + 1, 1);
		add(y - reach, -1);
	}
	return means;
}

/** Each pixel that has one of this `value` within the window round it gets it too. */
function spread(
	mask: Uint8Array,
	width: number,
	height: number,
	[across, down]: readonly [number, number],
	value: 0 | 1,
): Uint8Array {
	const along = (
		from: Uint8Array,
		size: number,
		rows: number,
		length: number,
		next: number,
		to: number,
	) => {
		if (size < 2) return from;
		const out = new Uint8Array(from.length);
		const before = size >> 1;
		for (let row = 0; row < rows; row++) {
			let count = 0;
			const has = (i: number) =>
				i >= 0 && i < length && from[row * to + i * next] === value ? 1 : 0;
			for (let i = -before; i < size - before; i++) count += has(i);
			for (let i = 0; i < length; i++) {
				out[row * to + i * next] = count > 0 ? value : 1 - value;
				count += has(i + size - before) - has(i - before);
			}
		}
		return out;
	};
	return along(along(mask, across, height, width, 1, width), down, width, height, width, 1);
}

/** A piece of ink that hangs together: its box, and how many pixels it has. */
interface InkPart extends Rect {
	area: number;
}

/** The pieces of ink that hang together, also over a corner, and which one each pixel is of. The first stands for none. */
function partsOf(
	mask: Uint8Array,
	width: number,
	height: number,
): { labels: Int32Array; parts: InkPart[] } {
	const labels = new Int32Array(mask.length);
	const parts: InkPart[] = [{ x: 0, y: 0, w: 0, h: 0, area: 0 }];
	const open: number[] = [];
	for (let start = 0; start < mask.length; start++) {
		if (!mask[start] || labels[start]) continue;
		const label = parts.length;
		let [left, right, top, bottom, area] = [width, 0, height, 0, 0];
		labels[start] = label;
		open.push(start);
		while (open.length > 0) {
			const i = open.pop()!;
			const [x, y] = [i % width, Math.floor(i / width)];
			area++;
			left = Math.min(left, x);
			right = Math.max(right, x);
			top = Math.min(top, y);
			bottom = Math.max(bottom, y);
			for (let row = Math.max(0, y - 1); row <= Math.min(height - 1, y + 1); row++)
				for (let column = Math.max(0, x - 1); column <= Math.min(width - 1, x + 1); column++) {
					const next = row * width + column;
					if (!mask[next] || labels[next]) continue;
					labels[next] = label;
					open.push(next);
				}
		}
		parts.push({ x: left, y: top, w: right - left + 1, h: bottom - top + 1, area });
	}
	return { labels, parts };
}
