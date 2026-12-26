import type { Page, Rect } from '@ra-atr/document';
import type { Finding } from '@ra-atr/reading';
import type { Failure } from './engine/failure.ts';

export type { BBox, Line, LineGroup, LineWord, Page, Point, Rect, Size } from '@ra-atr/document';

/** One read by the page reader: the whole image, or a region the user drew, read as a page of its own. */
export interface PageRead {
	id: string;
	/** What was read, in image pixels. */
	rect: Rect;
	whole: boolean;
	/**
	 * `reading` until the answer ends; `done`: the model ended it; `incomplete`: the token limit cut it off;
	 * `stopped`: the user stopped it; `error`: it failed (`failure` says why).
	 */
	status: 'reading' | 'done' | 'incomplete' | 'stopped' | 'error';
	failure?: Failure;
	/** After a `PageTooLarge` error: the longer side at which this page fits the GPU. */
	fitSide?: number;
	/** The longer side the image was scaled down to before it was read; unset: read as it is. */
	scaledTo?: number;
	/** The longer side the user asked for ("Read it smaller"); a repeat of this read keeps it. */
	requestedSide?: number;
	/** A region that was read as one table, because it was one before or the person said so; a repeat keeps it. */
	asTable?: boolean;
	/** The model that read it, by the name people know it by. */
	model?: string;
	/** The group of each block of the answer, by the block's place in it. */
	groupIds: string[];
	/** The one of them that is being written. */
	open?: string;
}

/**
 * A page of an open volume: what was read on it, and what it takes to show it and to read it again. A scan is one page,
 * or two when it was cut at the fold of an opening (`part`).
 */
export interface ImageDocument extends Page {
	id: string;
	volumeId: string;
	/** The number of its scan. */
	pageNumber: number;
	/** The address of its picture in this window; '' until the picture has been fetched. */
	imageUrl: string;
	/** Why the picture could not be fetched. */
	imageError?: string;
	/** A small picture of its whole scan, for the page strip and the gallery; unset until there is one. */
	thumbUrl?: string;
	lineCounter: number;
	groupCounter: number;
	/** The page reader's reads of this image, oldest first. */
	reads?: PageRead[];
	readCounter?: number;
	/** Why the last read of the page failed, where no read of the page reader says it. */
	failure?: Failure;
	/** The line pipeline has read the page and found no text on it. */
	nothingFound?: boolean;
	/** While a region of it is being read: the block that what this brings comes before. Unset: it comes at the end. */
	gap?: string;
	/** What its scan shows, once that was looked at. On the scan's first page, as is the next. */
	finding?: Finding;
	/** A person said which pages the scan is made into. */
	arrangedByHand?: boolean;
}
