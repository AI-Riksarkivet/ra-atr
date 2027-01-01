import type { Page, Part, Rect } from '@ra-atr/document';
import type { Finding, OwnPrompt } from '@ra-atr/reading';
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
	/** So many words more came as it was read a second time, since a part of it had been passed over. */
	gained?: number;
	/** The boxes that the model gave do not fit the page's writing. */
	astray?: boolean;
	/** The longer side the user asked for ("Read it smaller"); a repeat of this read keeps it. */
	requestedSide?: number;
	/** A region that was read as one table, because it was one before or the person said so; a repeat keeps it. */
	asTable?: boolean;
	/** The model that read it, by the name people know it by. */
	model?: string;
	/** What a person had it asked; unset where it was asked as usual. */
	prompt?: OwnPrompt;
	/** The group of each block of the answer, by the block's place in it. */
	groupIds: string[];
	/** The one of them that is being written. */
	open?: string;
}

/** Where the text of a page is from. */
export interface Made {
	/** When its reading ended, when its file was loaded, or when a person began to write it. */
	at: number;
	/** The file that it was loaded from; unset where a model has read it, or a person has written all of it. */
	file?: string;
	/** It stood in that file already, a PDF with its pictures: what has read it nobody knows, nor whether it is right. */
	inPdf?: true;
	/** Riksarkivet had it: a program of theirs has read it. */
	inArchive?: true;
}

/**
 * One of the other texts of a page: what it said before it was read again, or a transcription that was loaded beside it.
 * It never changes. This is what is known of it; what stands in it is on the shelf by itself.
 */
export interface TextVersion {
	id: string;
	/** The part of the scan that it is of; unset: the scan as it is. */
	part?: Part;
	/** Unset for a text from before this was noted. */
	made?: Made;
	/** What has read it, each by the name that people know it by. */
	models: string[];
	/** What a person had them asked for it, each thing once; unset where they were asked as usual. */
	prompts?: OwnPrompt[];
	lines: number;
	/** So many of them a person has corrected or found right. */
	seen: number;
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
	/** Where its text is from; unset where it has none, and for a text from before this was noted. */
	made?: Made;
	/** While a region of it is being read: the block that what this brings comes before. Unset: it comes at the end. */
	gap?: string;
	/** What its scan shows, once that was looked at. On the scan's first page, as are the next two. */
	finding?: Finding;
	/** A person said which pages the scan is made into. */
	arrangedByHand?: boolean;
	/**
	 * The page's PDF was not asked yet whether it holds the page's text, or the text that Riksarkivet has of it was not
	 * fetched yet. Of the scan's first page, too.
	 */
	mayHoldText?: true | undefined;
	/** The other texts of the scan's pages. */
	versions?: TextVersion[];
}
