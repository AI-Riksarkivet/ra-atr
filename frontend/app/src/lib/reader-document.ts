/**
 * The page reader's answers in ra-atr's documents: a block becomes a group, each line of its text a line.
 * Plain functions over a document, so that they run in tests without a browser.
 *
 * While a block is being written it is "open". Swemotron-HTR and Nemotron write its top-left corner, its text, its
 * bottom-right corner and its class, in that order; other models say first what it is and where, or never where.
 */
import { isTable, isWorkedOn, type Looked, notesApart } from '@ra-atr/document';
import {
	type Block,
	boxToPixels,
	carry,
	classOfOpen,
	NO_PLACE,
	type ReaderWord,
	type Standing,
	sureOfLine,
} from '@ra-atr/reading';
import { frozen } from '#lib/library/plain.ts';
import type { ImageDocument, LineGroup, LineWord, PageRead, Rect } from './types';

/** The name of a block of which the model has not said yet what it is. */
export const OPEN_BLOCK_NAME = '…';

/** The name of a block that the page reader found, until a person gives it another. */
export const readerName = (blockClass: string, id: string): string =>
	`${blockClass} ${id.replace('group-', '')}`;

/** The block's name when it has this id instead. */
export const renamed = (
	{ id, name, blockClass }: Pick<LineGroup, 'id' | 'name' | 'blockClass'>,
	next: string,
): string =>
	blockClass && name === readerName(blockClass, id) ? readerName(blockClass, next) : name;

/** Put a new block on the page: at its end, or where a region of it is being read. */
export function addGroup(doc: Pick<ImageDocument, 'groups' | 'gap'>, group: LineGroup): void {
	const at = doc.groups.findIndex(({ id }) => id === doc.gap);
	doc.groups = doc.groups.toSpliced(at < 0 ? doc.groups.length : at, 0, group);
}

/**
 * Remove groups and their lines. A read that ended and is left without a group is forgotten; one that
 * failed stays until `clearFailedReads`, so that its error can be shown.
 */
export function removeGroups(
	doc: Pick<ImageDocument, 'groups' | 'lines' | 'reads'>,
	groupIds: Iterable<string>,
): void {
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

/** Start a read: its record on the document. `replaces` are removed first (their reads with them). */
export function beginRead(
	doc: ImageDocument,
	rect: Rect,
	whole: boolean,
	replaces: Iterable<string> = [],
	{
		requestedSide,
		asTable,
		model,
		prompt,
	}: Pick<PageRead, 'requestedSide' | 'asTable' | 'model' | 'prompt'> = {},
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
		...(asTable ? { asTable } : {}),
		...(model ? { model } : {}),
		...(prompt ? { prompt } : {}),
	};
	doc.reads = [...(doc.reads ?? []), read];
	return read;
}

const lengthOf = (lines: readonly string[]): number =>
	lines.reduce((sum, { length }) => sum + length, 0);

/** How many letters the blocks have. */
export const lettersIn = (blocks: readonly Block[]): number =>
	blocks.reduce((sum, { lines }) => sum + lengthOf(lines), 0);

/** The first of the lines' letters, as many as asked for. */
function firstLines(lines: readonly string[], letters: number): string[] {
	const first: string[] = [];
	for (const line of lines) {
		if (letters <= 0) break;
		first.push(line.slice(0, letters));
		letters -= line.length;
	}
	return first;
}

/** What stood there when the answer had so many letters: a block that has more was still being written. */
export function firstOf(blocks: readonly Block[], letters: number): Block[] {
	const first: Block[] = [];
	for (const block of blocks) {
		const length = lengthOf(block.lines);
		if (length > letters) {
			const lines = firstLines(block.lines, letters);
			if (letters > 0) first.push({ ...block, isOpen: true, lines });
			break;
		}
		first.push(block);
		letters -= length;
	}
	return first;
}

export const isSameRect = (a: Rect, b: Rect): boolean =>
	a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;

/** As much of a box as lies in a part of the page, in whole pixels; on its edge where that is nothing. */
function heldIn(part: Rect, [x1, y1, x2, y2]: readonly [number, number, number, number]): Rect {
	const across = (x: number) => Math.min(Math.max(x, part.x), part.x + part.w);
	const down = (y: number) => Math.min(Math.max(y, part.y), part.y + part.h);
	const [left, top] = [across(x1), down(y1)];
	return {
		x: Math.round(left),
		y: Math.round(top),
		w: Math.max(1, Math.round(across(x2) - left)),
		h: Math.max(1, Math.round(down(y2) - top)),
	};
}

/**
 * Put the answer so far into the document. Its boxes are fractions of what the model was `shown` of the page: what is to
 * be read, or a larger sheet round it that is blank. Line ids stay the same from one call to the next, and a block
 * that has closed is not written again, so an edit made in it while a later block streams is kept. Of the open one only
 * what is new is written: this is done for every picture on the screen while the text flows. `isAnew`: it is another
 * answer than the one that stands there, and takes its place.
 */
export function applyBlocks(
	doc: ImageDocument,
	readId: string,
	blocks: readonly Block[],
	shown?: Rect,
	{ isAnew = false } = {},
): void {
	const read = doc.reads?.find((r) => r.id === readId);
	if (!read) return;
	const { x, y, w, h } = shown ?? read.rect;
	const groups = new Map(doc.groups.map((g) => [g.id, g]));
	const lines = new Map(doc.lines.map((l) => [l.id, l]));

	blocks.forEach(({ cls, box, start = [0, 0], isOpen, lines: texts }, index) => {
		const known = read.groupIds[index];
		let group = known ? groups.get(known) : undefined;
		// One that has closed is done, and one that the user deleted stays deleted.
		if (known && (!group || (known !== read.open && !isAnew))) return;
		if (!group) {
			doc.groupCounter++;
			group = {
				id: `group-${doc.groupCounter}`,
				name: OPEN_BLOCK_NAME,
				lineIds: [],
				collapsed: false,
				reader: true,
				readId,
				...(read.model ? { model: read.model } : {}),
			};
			read.groupIds[index] = group.id;
			groups.set(group.id, group);
			addGroup(doc, group);
		}
		read.open = isOpen ? group.id : undefined;

		const [x1, y1, x2, y2] = boxToPixels(box ?? [...start, ...start], w, h);
		const bbox = heldIn(read.rect, [x + x1, y + y1, x + x2, y + y2]);
		// Without a box, only the corner that the model has written so far; nothing draws it.
		if (!box) bbox.w = bbox.h = 0;
		if (box && !(group.rect && isSameRect(group.rect, bbox))) group.rect = bbox;
		if (cls === null) {
			// Nobody knows yet what it is. Rows stand in columns from the first one on.
			if (classOfOpen(texts) === 'Table') group.blockClass = 'Table';
		} else if (cls !== group.blockClass || group.name === OPEN_BLOCK_NAME) {
			group.blockClass = cls;
			group.name = readerName(cls, group.id);
		}

		const kept: number[] = [];
		texts.forEach((text, j) => {
			const line = group.lineIds[j] !== undefined ? lines.get(group.lineIds[j]) : undefined;
			if (line) {
				// They are those of what stood there.
				if (isAnew) delete line.words;
				line.text = text;
				if (!isSameRect(line.bbox, bbox)) line.bbox = { ...bbox, confidence: 0 };
				line.complete = !isOpen;
				kept.push(line.id);
			} else {
				const id = doc.lineCounter++;
				const made = {
					id,
					bbox: { ...bbox, confidence: 0 },
					text,
					confidence: 0,
					complete: !isOpen,
				};
				doc.lines = [...doc.lines, made];
				lines.set(id, made);
				kept.push(id);
			}
		});
		const dropped = new Set(group.lineIds.filter((id) => !kept.includes(id)));
		if (dropped.size) doc.lines = doc.lines.filter((l) => !dropped.has(l.id));
		if (kept.length !== group.lineIds.length) group.lineIds = kept;
	});

	// A block that the answer no longer has: it says an earlier one again, which shows once it is closed.
	if (read.groupIds.length > blocks.length) {
		const gone = new Set(read.groupIds.slice(blocks.length));
		const lineIds = new Set(doc.groups.filter((g) => gone.has(g.id)).flatMap((g) => g.lineIds));
		read.groupIds = read.groupIds.slice(0, blocks.length);
		doc.lines = doc.lines.filter((l) => !lineIds.has(l.id));
		doc.groups = doc.groups.filter((g) => !gone.has(g.id));
	}
}

/** Whether these blocks stand on the page as the model wrote them: nobody has changed, moved or approved anything since. */
export function isAsWritten(
	{ groups, lines, reads }: ImageDocument,
	readId: string,
	blocks: readonly Block[],
): boolean {
	const { groupIds = [] } = reads?.find(({ id }) => id === readId) ?? {};
	const ofPage = new Map(lines.map((line) => [line.id, line]));
	return blocks.every((block, i) => {
		const group = groups.find(({ id }) => id === groupIds[i]);
		return (
			group?.lineIds.length === block.lines.length &&
			group.lineIds.every((id, n) => {
				const line = ofPage.get(id);
				return line?.text === block.lines[n] && !isWorkedOn(line);
			})
		);
	});
}

/**
 * Leave out what a read brought of the page round its part, which the model was shown as well. A line that a person has
 * changed or approved meanwhile stays.
 */
export function leaveOut(
	doc: ImageDocument,
	readId: string,
	blocks: readonly Block[],
	standing: readonly Standing[],
): void {
	const read = doc.reads?.find(({ id }) => id === readId);
	if (!read) return;
	const lines = new Map(doc.lines.map((line) => [line.id, line]));
	const [goneLines, goneGroups] = [new Set<number>(), new Set<string>()];
	for (const [i, { isIn, lines: own }] of standing.entries()) {
		const group = doc.groups.find(({ id }) => id === read.groupIds[i]);
		const texts = blocks[i].lines;
		if (group?.lineIds.length !== texts.length) continue;
		for (const [n, id] of group.lineIds.entries()) {
			const line = lines.get(id);
			const part = own[n];
			if (!line || line.text !== texts[n] || isWorkedOn(line)) continue;
			if (!part) goneLines.add(id);
			else if (part.text !== line.text) {
				line.text = part.text;
				line.words &&= frozen(carry(part.text, line.words.slice(part.from, part.to)));
				line.confidence = sureOfLine(
					(line.words ?? []).flatMap(({ certainty }) => certainty ?? []),
				);
			}
		}
		const left = group.lineIds.filter((id) => !goneLines.has(id));
		if (left.length === 0 && (texts.length > 0 || !isIn)) goneGroups.add(group.id);
		else if (left.length < texts.length) group.lineIds = left;
	}
	doc.lines = doc.lines.filter(({ id }) => !goneLines.has(id));
	removeGroups(doc, goneGroups);
}

/** Where on the page the model looked, of what it was `shown` of it: what lies in the `part` that was to be read. */
export function lookedFrom({ spot, at }: Looked, shown: Rect, part: Rect): Looked {
	const start = [shown.x, shown.y, 0];
	const onPage = at.map((v, i) => v + start[i % 3]);
	if (isSameRect(shown, part)) return { spot, at: onPage };
	const isIn = (i: number) => {
		const [x, y] = [onPage[i] - part.x, onPage[i + 1] - part.y];
		return x >= 0 && x <= part.w && y >= 0 && y <= part.h;
	};
	return { spot, at: onPage.filter((_, i) => isIn(i - (i % 3))) };
}

/**
 * Give the lines of a read whose blocks are in the document their words: how sure the model was of them, and about where
 * it looked for them, if it says. That is in pixels of what it was `shown` (`applyBlocks`), which has the page's own size:
 * the words only move to where that lies.
 */
export function applyWords(
	doc: ImageDocument,
	readId: string,
	words: readonly ReaderWord[],
	shown?: Rect,
): void {
	const read = doc.reads?.find((r) => r.id === readId);
	if (!read) return;
	const { rect: part } = read;
	const from = shown ?? part;
	const placed = ([x1, y1, x2, y2]: NonNullable<ReaderWord['box']>) =>
		heldIn(part, [from.x + x1, from.y + y1, from.x + x2, from.y + y2]);
	const groups = new Map(doc.groups.map((g) => [g.id, g]));
	const lines = new Map(doc.lines.map((l) => [l.id, l]));
	for (const [index, inBlock] of Map.groupBy(words, ({ block }) => block)) {
		const { lineIds = [] } = groups.get(read.groupIds[index] ?? '') ?? {};
		for (const [at, inLine] of Map.groupBy(inBlock, (word) => word.line)) {
			const line = lines.get(lineIds[at]);
			if (!line) continue;
			const known = inLine.map(({ text, box, certainty, looked, others }): LineWord => ({
				text,
				bbox: box ? placed(box) : NO_PLACE,
				certainty,
				looked: looked && lookedFrom(looked, from, part),
				...(others && { others }),
			}));
			// A person may have corrected the line meanwhile.
			const carried = carry(line.text, known);
			line.words = frozen(carried);
			line.placed = false;
			line.confidence = sureOfLine(carried.flatMap(({ certainty }) => certainty ?? []));
		}
	}
}

/**
 * End a read. The text of a block that never closed is kept. Where it stands may never have been said, and then it has no
 * place on the page, nor what it is, and then it is called text if it does not look like a table. An answer that the
 * model ended in the middle of a block is no more complete than one that was cut off.
 */
export function finishRead(
	doc: ImageDocument,
	readId: string,
	outcome: Pick<
		PageRead,
		'status' | 'failure' | 'fitSide' | 'scaledTo' | 'gained' | 'astray' | 'prompt'
	>,
): void {
	const read = doc.reads?.find((r) => r.id === readId);
	if (!read) return;
	Object.assign(read, outcome);
	const group = doc.groups.find(({ id }) => id === read.open);
	delete read.open;
	if (!group) return;
	if (read.status === 'done') read.status = 'incomplete';
	const isAsked = read.asTable && group.id === read.groupIds[0];
	group.blockClass = isAsked ? 'Table' : (group.blockClass ?? 'Text');
	group.name = readerName(group.blockClass, group.id);
	const lineIds = new Set(group.lineIds);
	for (const line of doc.lines) if (lineIds.has(line.id)) line.complete = true;
	if (lineIds.size === 0) doc.groups = doc.groups.filter(({ id }) => id !== group.id);
}

/**
 * Take the notes in the margin out of the text of a page that was read just now, each as a region of its own beside the
 * paragraph it belongs to. The page reader writes many of them in between the lines of the text.
 */
export function setNotesApart(doc: Pick<ImageDocument, 'groups' | 'lines' | 'groupCounter'>): void {
	const parts = notesApart(doc);
	if (!parts) return;
	const lines = new Map(doc.lines.map((line) => [line.id, line]));
	const kept = new Set<LineGroup>();
	doc.groups = parts.map(({ from, lineIds, rect, isNote }) => {
		let group = from;
		if (isNote || kept.has(from)) {
			doc.groupCounter++;
			const id = `group-${doc.groupCounter}`;
			const blockClass = isNote ? 'Marginalia' : from.blockClass;
			group = { ...from, id, blockClass, name: readerName(blockClass ?? '', id) };
		} else kept.add(from);
		group.lineIds = lineIds;
		if (rect) {
			group.rect = rect;
			for (const id of lineIds) lines.get(id)!.bbox = { ...rect, confidence: 0 };
		}
		return group;
	});
}

export interface PlannedRead {
	rect: Rect;
	whole: boolean;
	/** Groups the read replaces. */
	replaces: string[];
	/** Scale the image down to this longer side before reading; unset: the reader's own choice. */
	maxSide?: number;
	/** Read it as one table. */
	asTable?: boolean;
}

type Read = Pick<ImageDocument, 'groups' | 'reads'>;

export const readOf = ({ reads }: Read, { readId }: LineGroup): PageRead | undefined =>
	reads?.find(({ id }) => id === readId);

/** Whether all that is on the page are regions that a person drew or gave another box: they are what is read again. */
export const isOfRegions = (doc: Read): boolean =>
	doc.groups.length > 0 &&
	doc.groups.every((group) => {
		const read = readOf(doc, group);
		return group.rect && (group.reshaped || (read ? !read.whole : group.drawn));
	});

/**
 * What reading a page again reads: each of the regions that a person drew or gave another box, in place of what was read
 * there, where nothing else is on the page; else the whole page, in place of everything.
 */
export function rereadPlan(
	doc: ImageDocument,
	image: { width: number; height: number },
): PlannedRead[] {
	if (isOfRegions(doc)) {
		/** Reads that a region was taken out of, by giving it another box: each of theirs is read by itself. */
		const split = new Set(doc.groups.flatMap(({ reshaped, readId }) => (reshaped && readId) || []));
		const readBy = (group: LineGroup) => {
			const read = readOf(doc, group);
			return read && !split.has(read.id) ? read : group;
		};
		return [...Map.groupBy(doc.groups, readBy)].map(([by, groups]) => {
			// A table stays one when it is read again.
			const isOne = groups.length === 1 && isTable(groups[0]);
			const asTable = isOne || ('asTable' in by && by.asTable);
			return {
				rect: by.rect!,
				whole: false,
				replaces: groups.map(({ id }) => id),
				maxSide: 'requestedSide' in by ? by.requestedSide : undefined,
				...(asTable && { asTable }),
			};
		});
	}
	return [
		{
			rect: { x: 0, y: 0, w: image.width, h: image.height },
			whole: true,
			replaces: doc.groups.map(({ id }) => id),
			maxSide: doc.reads?.find(({ whole }) => whole)?.requestedSide,
		},
	];
}
