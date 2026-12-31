/** What the reading of a page has come to, from what is on the page. */
import { isSeen, isWorkedOn } from '@ra-atr/document';
import { titleOf, type OwnPrompt } from '@ra-atr/reading';
import type { ImageDocument, Line, PageRead } from '#lib/types.ts';
import type { Failure } from './failure.ts';

/** `partly`: a part of it was not read: the reading was stopped or cut off, or a line failed. */
export type PageResult = 'unread' | 'read' | 'partly' | 'failed';

/** What is on a page, as far as that says it. */
type Read = Pick<ImageDocument, 'groups' | 'lines' | 'reads' | 'failure' | 'nothingFound'>;

/** Neither a model nor a person has put any text on it: a frame that was drawn to write in may be empty yet. */
export const isBare = ({ groups, lines }: Pick<Read, 'groups' | 'lines'>): boolean =>
	lines.length === 0 && groups.every(({ model, readId }) => !model && !readId);

export function resultOf(page: Read): PageResult {
	const { lines, reads = [] } = page;
	const failed = !!page.failure || reads.some(({ status }) => status === 'error');
	if (isBare(page)) return failed ? 'failed' : foundNothing(page) ? 'read' : 'unread';
	const cut = reads.some(({ status }) => status === 'incomplete' || status === 'stopped');
	return failed || cut || lines.some(({ complete }) => !complete) ? 'partly' : 'read';
}

/** The reading of it, or of a part of it, that has failed. */
export const failedRead = ({ reads }: Pick<ImageDocument, 'reads'>): PageRead | undefined =>
	reads?.find(({ status }) => status === 'error');

/** What came in the way of reading it; undefined where nothing did. */
export const failureOn = (page: Pick<ImageDocument, 'failure' | 'reads'>): Failure | undefined =>
	page.failure ?? failedRead(page)?.failure;

/**
 * Whether a person stopped its reading, or the server was gone before its end. A model that has not come to the end is
 * another matter: what it left out a person can write.
 */
export const brokeOff = ({ reads }: Pick<ImageDocument, 'reads'>): boolean =>
	!!reads?.some(({ status }) => status === 'stopped' || status === 'error');

/** Whether a person can say that the page is right as it stands: there is nothing on it that is still to be read. */
export const canBeChecked = (page: Pick<Read, 'lines' | 'reads'>): boolean =>
	page.lines.length > 0 && page.lines.every(({ complete }) => complete) && !brokeOff(page);

/** Whether they have: each of its lines was corrected, or found right. */
export const isChecked = (page: Pick<Read, 'lines' | 'reads'>): boolean =>
	canBeChecked(page) && page.lines.every(isSeen);

/** What has come of its reading, and `checked` where a person has gone through that. */
export const standingOf = (page: Read): PageResult | 'checked' =>
	isChecked(page) ? 'checked' : resultOf(page);

/** The page was read, and there is no text on it. */
export const foundNothing = (page: Read): boolean =>
	isBare(page) && (!!page.nothingFound || !!page.reads?.some(({ status }) => status === 'done'));

/** A line that the model is no surer of is a guess, where that is so for at least this share of the page's lines. */
const GUESS = { sure: 0.2, share: 0.5 };

/**
 * The lines that the page reader only guessed: shown a page or an empty form without writing it often writes a few words
 * or figures all the same, and hardly believes in them. A few such lines among others are a hand that is hard to read.
 */
export function guessesOf<T extends Pick<Line, 'text' | 'confidence'>>(lines: readonly T[]): T[] {
	const written = lines.filter(({ text }) => text.trim());
	// 0: how sure it was is not known.
	const guesses = written.filter(({ confidence }) => confidence > 0 && confidence < GUESS.sure);
	return guesses.length >= written.length * GUESS.share ? guesses : [];
}

const isSamePrompt = (one: OwnPrompt = {}, other: OwnPrompt = {}): boolean =>
	one.words === other.words && one.asRegions === other.asRegions;

/**
 * Whether the page is as this model alone has read it, to the end: it would only say the same of it again. `model`: its
 * name on the record; `prompt`: what a person has it asked now.
 */
export function isAsReadBy(
	page: Read & Pick<ImageDocument, 'made'>,
	model: string,
	prompt?: OwnPrompt,
): boolean {
	const { groups, lines, reads = [], made } = page;
	if (resultOf(page) !== 'read' || made?.file !== undefined || lines.some(isWorkedOn)) return false;
	if (!reads.every((read) => read.asTable || isSamePrompt(read.prompt, prompt))) return false;
	const readers = (isBare(page) ? reads : groups).flatMap(({ model }) => model ?? []);
	return readers.length > 0 && readers.every((name) => titleOf(name) === titleOf(model));
}

/** Whether reading the volume reads this page: not where that would only repeat it, or undo a person's work. */
export function wantsReading(page: ImageDocument): boolean {
	const result = resultOf(page);
	if (result !== 'partly') return result !== 'read';
	return (
		!page.lines.some(({ edited, partly }) => edited && partly !== 'listed') &&
		!page.reads?.some((r) => r.status === 'incomplete')
	);
}
