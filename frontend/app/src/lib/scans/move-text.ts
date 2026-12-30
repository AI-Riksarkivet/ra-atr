/**
 * What was read on a scan's pages, moved to the pages that the scan is made into instead: each line goes to the page it
 * stands on, and a block that lies over two pages becomes one on each.
 */
import {
	pagePoint,
	pageRect,
	partSize,
	placeOfLine,
	scanPoint,
	scanRect,
	type Looked,
	type Part,
} from '@ra-atr/document';
import { renamed } from '#lib/reader-document.ts';
import type { ImageDocument, Line, LineGroup, PageRead, Point, Rect } from '#lib/types.ts';

/** What was read on a page, and what its ids are counted by. */
export type Reading = Pick<
	ImageDocument,
	'groups' | 'lines' | 'groupCounter' | 'lineCounter' | 'reads' | 'readCounter'
>;

/** The page that is being made, its text in its own pixels and with ids of its own. */
class Sheet {
	readonly groups: LineGroup[] = [];
	readonly lines: Line[] = [];
	readonly #reads = new Map<string, PageRead>();

	constructor(readonly part: Part) {}

	/** Take these lines of a block, or a block that has none. `name`: which read of which page wrote it. */
	take(
		from: Part,
		group: LineGroup,
		lines: readonly Line[],
		read?: [name: string, read: PageRead],
	) {
		const [rect, at] = [this.#rectFrom(from), this.#pointFrom(from)];
		const { width, height } = partSize(this.part);
		const within = ({ x, y, w, h }: Rect): Rect => {
			const [left, top] = [Math.max(0, x), Math.max(0, y)];
			return {
				x: left,
				y: top,
				w: Math.min(width, x + w) - left,
				h: Math.min(height, y + h) - top,
			};
		};
		const block = group.rect && within(rect(group.rect));
		const id = `group-${this.groups.length + 1}`;
		const own = lines.map((line): Line => ({
			...line,
			id: this.lines.length + lines.indexOf(line),
			bbox: {
				...line.bbox,
				...(group.reader ? block : rect(line.bbox)),
				...(line.bbox.polygon && { polygon: line.bbox.polygon.map(at) }),
				...(line.bbox.baseline && { baseline: line.bbox.baseline.map(at) }),
			},
			...(line.words && {
				words: line.words.map((word) => ({
					...word,
					bbox: word.bbox.w > 0 ? rect(word.bbox) : word.bbox,
					...(word.looked && { looked: this.#lookedFrom(from, word.looked, at) }),
				})),
			}),
		}));
		this.lines.push(...own);
		const { regionId: _, ...kept } = group;
		this.groups.push({
			...kept,
			id,
			name: renamed(group, id),
			lineIds: own.map((line) => line.id),
			...(block && { rect: block }),
			...(read && { readId: this.#readOf(...read, id, within(rect(read[1].rect))) }),
		});
	}

	get reading(): Reading {
		return {
			groups: this.groups,
			lines: this.lines,
			groupCounter: this.groups.length,
			lineCounter: this.lines.length,
			reads: [...this.#reads.values()],
			readCounter: this.#reads.size,
		};
	}

	#rectFrom = (from: Part) => (rect: Rect) => pageRect(this.part, scanRect(from, rect));
	#pointFrom = (from: Part) => (at: Point) => pagePoint(this.part, scanPoint(from, at));

	#lookedFrom(from: Part, { spot: [w, h], at }: Looked, to: (at: Point) => Point): Looked {
		const moved = new Float32Array(at);
		for (let i = 0; i < at.length; i += 3) {
			const { x, y } = to({ x: at[i], y: at[i + 1] });
			moved.set([x, y], i);
		}
		return { spot: (from.turn - this.part.turn) % 180 === 0 ? [w, h] : [h, w], at: moved };
	}

	/** The id here of the read that wrote the group. A size that was found to fit is that of another picture. */
	#readOf(name: string, { fitSide: _, ...read }: PageRead, group: string, rect: Rect): string {
		const known = this.#reads.get(name);
		if (known) known.groupIds.push(group);
		else {
			const id = `read-${this.#reads.size + 1}`;
			this.#reads.set(name, { ...read, id, rect, groupIds: [group] });
		}
		return this.#reads.get(name)!.id;
	}
}

const middle = ({ x, y, w, h }: Rect): Point => ({ x: x + w / 2, y: y + h / 2 });

type Placed = Reading & { part: Part };

/** Lines of a block that stand on the same new page. */
interface Piece {
	/** Which of the new pages; -1 for none of them. */
	to: number;
	from: Part;
	group: LineGroup;
	lines: Line[];
	read?: [name: string, read: PageRead];
}

function* piecesOf(from: readonly Placed[], to: readonly Part[]): Generator<Piece> {
	/** The new page that a point of an old one is on. */
	const pageAt = (part: Part, at: Point): number => {
		const { x, y } = scanPoint(part, at);
		return to.findIndex(
			({ rect }) => x >= rect.x && x < rect.x + rect.w && y >= rect.y && y < rect.y + rect.h,
		);
	};
	for (const [p, { part, groups, lines, reads = [] }] of from.entries()) {
		const byId = new Map(lines.map((line) => [line.id, line]));
		for (const group of groups) {
			const own = group.lineIds.flatMap((id) => byId.get(id) ?? []);
			const places = own.map((line) => {
				const place = placeOfLine(line, group);
				return place && pageAt(part, middle(place));
			});
			// A line that nothing is known of goes where the one before it goes, the first ones where the next does.
			let at: number =
				places.find((place) => place !== null) ??
				(group.rect ? pageAt(part, middle(group.rect)) : 0);
			const pages = places.map((place) => (at = place ?? at));
			if (own.length === 0) pages.push(at);
			const read = reads.find(({ id }) => id === group.readId);
			for (const page of new Set(pages)) {
				const here = own.filter((_, i) => pages[i] === page);
				const name = read && `${p} ${read.id}`;
				yield { to: page, from: part, group, lines: here, ...(name && { read: [name, read] }) };
			}
		}
	}
}

/** The text of the pages in `from` on pages for the parts in `to`, but for the lines that stand on none of them. */
export function moveText(from: readonly Placed[], to: readonly Part[]): Reading[] {
	const sheets = to.map((part) => new Sheet(part));
	for (const { to: page, from: part, group, lines, read } of piecesOf(from, to))
		sheets[page]?.take(part, group, lines, read);
	return sheets.map(({ reading }) => reading);
}

/** How many lines of the pages in `from` stand on none of the parts in `to`. */
export function linesOutside(from: readonly Placed[], to: readonly Part[]): number {
	let count = 0;
	for (const { to: page, lines } of piecesOf(from, to)) if (page < 0) count += lines.length;
	return count;
}
