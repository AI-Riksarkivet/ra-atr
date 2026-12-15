/**
 * The page reader's answers in ra-atr's documents: a block becomes a group, each line of its text a line.
 * Plain functions over a document, so that they run in tests without a browser.
 *
 * The model writes a block as its top-left corner, its text, its bottom-right corner and its class, in that
 * order. While a block is being written it is "open": it has text and no rectangle yet.
 */
import { boxToPixels, type Block } from './reader/answer';
import type { ImageDocument, LineGroup, PageRead } from './types';

export interface Rect {
	x: number;
	y: number;
	w: number;
	h: number;
}

/** The name of a block that is still being written. */
export const OPEN_BLOCK_NAME = '…';

/** A block's text as lines: split on the model's newlines, blank lines dropped. */
export function blockLines(text: string): string[] {
	return text
		.split('\n')
		.map((line) => line.trim())
		.filter(Boolean);
}

const centreIn = (inner: Rect, outer: Rect) => {
	const cx = inner.x + inner.w / 2;
	const cy = inner.y + inner.h / 2;
	return cx >= outer.x && cx <= outer.x + outer.w && cy >= outer.y && cy <= outer.y + outer.h;
};

/**
 * Remove groups and their lines. A read that ended and is left without a group is forgotten; one that
 * failed stays until `clearFailedReads`, so that its error can be shown.
 */
export function removeGroups(doc: ImageDocument, groupIds: Iterable<string>): void {
	const gone = new Set(groupIds);
	if (gone.size === 0) return;
	const lineIds = new Set(doc.groups.filter((g) => gone.has(g.id)).flatMap((g) => g.lineIds));
	doc.lines = doc.lines.filter((line) => !lineIds.has(line.id));
	doc.groups = doc.groups.filter((g) => !gone.has(g.id));
	const alive = new Set(doc.groups.map((g) => g.readId));
	doc.reads = (doc.reads ?? []).filter(
		(r) => r.status === 'reading' || r.status === 'error' || alive.has(r.id),
	);
}

/**
 * Forget the reads that failed and those that ended without a block. Called when the user starts
 * something new on the page (not between the reads of one request, which may each fail).
 */
export function clearFailedReads(doc: ImageDocument): void {
	const alive = new Set(doc.groups.map((g) => g.readId));
	doc.reads = (doc.reads ?? []).filter(
		(r) => r.status === 'reading' || (r.status !== 'error' && alive.has(r.id)),
	);
}

/**
 * What a region drawn at `rect` replaces: the groups whose centre lies in the region, and the groups the
 * region's own centre lies in. The second matters when one block spans what the user now reads in parts
 * (an opening read as one page, then its left half drawn): without it the old block would stay under the
 * new ones and its text would be on the page twice.
 */
export function groupsReplacedBy(doc: ImageDocument, rect: Rect): string[] {
	return doc.groups
		.filter((g) => g.rect && (centreIn(g.rect, rect) || centreIn(rect, g.rect)))
		.map((g) => g.id);
}

/** Start a read: its record on the document. `replaces` are removed first (their reads with them). */
export function beginRead(
	doc: ImageDocument,
	rect: Rect,
	whole: boolean,
	replaces: Iterable<string> = [],
	requestedSide?: number,
): PageRead {
	removeGroups(doc, replaces);
	doc.readCounter = (doc.readCounter ?? 0) + 1;
	const read: PageRead = {
		id: `read-${doc.readCounter}`,
		rect,
		whole,
		status: 'reading',
		groupIds: [],
		...(requestedSide ? { requestedSide } : {}),
	};
	doc.reads = [...(doc.reads ?? []), read];
	return read;
}

/**
 * Put the answer so far into the document. `size` is the size in pixels of what was read (the image, or
 * the region); boxes are fractions of it. Line ids stay the same from one call to the next, and a block
 * that has closed is not written again, so an edit made in it while a later block streams is kept.
 */
export function applyBlocks(
	doc: ImageDocument,
	readId: string,
	blocks: readonly Block[],
	size: { width: number; height: number },
): void {
	const read = doc.reads?.find((r) => r.id === readId);
	if (!read) return;
	const groups = new Map(doc.groups.map((g) => [g.id, g]));
	const lines = new Map(doc.lines.map((l) => [l.id, l]));

	blocks.forEach((block, index) => {
		let group = read.groupIds[index] ? groups.get(read.groupIds[index]) : undefined;
		// A block whose group the user deleted stays deleted.
		if (read.groupIds[index] && !group) return;
		if (group?.rect) return;
		if (!group) {
			doc.groupCounter++;
			group = {
				id: `group-${doc.groupCounter}`,
				name: OPEN_BLOCK_NAME,
				lineIds: [],
				collapsed: false,
				reader: true,
				readId,
			};
			read.groupIds[index] = group.id;
			groups.set(group.id, group);
			doc.groups = [...doc.groups, group];
		}

		let bbox: Rect;
		if (block.box) {
			const [x1, y1, x2, y2] = boxToPixels(block.box, size.width, size.height);
			bbox = {
				x: Math.round(read.rect.x + x1),
				y: Math.round(read.rect.y + y1),
				w: Math.max(1, Math.round(x2 - x1)),
				h: Math.max(1, Math.round(y2 - y1)),
			};
			group.rect = bbox;
			group.blockClass = block.cls ?? 'Text';
			group.name = `${group.blockClass} ${group.id.replace('group-', '')}`;
		} else {
			// Only the corner the model has written so far; nothing draws it.
			const [sx, sy] = block.start ?? [0, 0];
			bbox = {
				x: Math.round(read.rect.x + sx * size.width),
				y: Math.round(read.rect.y + sy * size.height),
				w: 0,
				h: 0,
			};
		}

		const texts = blockLines(block.text);
		const closed = block.box !== null;
		const kept: number[] = [];
		texts.forEach((text, j) => {
			const line = group.lineIds[j] !== undefined ? lines.get(group.lineIds[j]) : undefined;
			if (line) {
				line.text = text;
				line.bbox = { ...bbox, confidence: 0 };
				line.complete = closed;
				kept.push(line.id);
			} else {
				const id = doc.lineCounter++;
				const made = {
					id,
					bbox: { ...bbox, confidence: 0 },
					text,
					confidence: 0,
					complete: closed,
				};
				doc.lines = [...doc.lines, made];
				lines.set(id, made);
				kept.push(id);
			}
		});
		const dropped = new Set(group.lineIds.filter((id) => !kept.includes(id)));
		if (dropped.size) doc.lines = doc.lines.filter((l) => !dropped.has(l.id));
		group.lineIds = kept;
	});

	// Blocks the answer no longer has (the model's exact repeats are dropped once they close).
	const extra = read.groupIds.slice(blocks.length).filter((id) => id && !groups.get(id)?.rect);
	read.groupIds = read.groupIds.slice(0, blocks.length);
	if (extra.length) {
		const gone = new Set(extra);
		const lineIds = new Set(doc.groups.filter((g) => gone.has(g.id)).flatMap((g) => g.lineIds));
		doc.lines = doc.lines.filter((l) => !lineIds.has(l.id));
		doc.groups = doc.groups.filter((g) => !gone.has(g.id));
	}
}

/** End a read. Text of a block that never closed is kept as it stands. */
export function finishRead(
	doc: ImageDocument,
	readId: string,
	outcome: Pick<PageRead, 'status' | 'error' | 'fitSide' | 'scaledTo'>,
): void {
	const read = doc.reads?.find((r) => r.id === readId);
	if (!read) return;
	Object.assign(read, outcome);
	const open = new Set(
		doc.groups.filter((g) => g.readId === readId && !g.rect).flatMap((g) => g.lineIds),
	);
	for (const line of doc.lines) if (open.has(line.id)) line.complete = true;
}

export interface PlannedRead {
	rect: Rect;
	whole: boolean;
	/** Groups the read replaces. */
	replaces: string[];
	/** Scale the image down to this longer side before reading; unset: the reader's own choice. */
	maxSide?: number;
}

/**
 * What "read this page again" reads. With region reads on the page, each is repeated and replaces its own
 * blocks, and the other blocks are left alone. A group that no read wrote (made by the line pipeline, or
 * loaded from the server) is treated as a drawn region: its rectangle is read and its blocks replace it.
 * Otherwise the whole page is read again.
 */
export function rereadPlan(
	doc: ImageDocument,
	image: { width: number; height: number },
): PlannedRead[] {
	const reads = doc.reads ?? [];
	const known = new Set(reads.map((r) => r.id));
	const byRead = (id: string) => doc.groups.filter((g) => g.readId === id).map((g) => g.id);
	const regions: PlannedRead[] = reads
		.filter((r) => !r.whole)
		.map((r) => ({ rect: r.rect, whole: false, replaces: byRead(r.id), maxSide: r.requestedSide }));
	const orphans: PlannedRead[] = doc.groups
		.filter((g): g is LineGroup & { rect: Rect } => !!g.rect && !(g.readId && known.has(g.readId)))
		.map((g) => ({ rect: g.rect, whole: false, replaces: [g.id] }));
	if (regions.length || orphans.length) return [...regions, ...orphans];
	return [
		{
			rect: { x: 0, y: 0, w: image.width, h: image.height },
			whole: true,
			replaces: doc.groups.map((g) => g.id),
			maxSide: reads.find((r) => r.whole)?.requestedSide,
		},
	];
}

/** The ids of the lines that belong to reader blocks: lines without a position of their own. */
export function readerLineIds(groups: readonly LineGroup[]): Set<number> {
	return new Set(groups.filter((g) => g.reader).flatMap((g) => g.lineIds));
}
