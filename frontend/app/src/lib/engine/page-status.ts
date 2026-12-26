/** What the reading of a page has come to, from what is on the page. */
import type { ImageDocument } from '#lib/types.ts';

/** `partly`: a part of it was not read: the reading was stopped or cut off, or a line failed. */
export type PageResult = 'unread' | 'read' | 'partly' | 'failed';

/** What is on a page, as far as that says it. */
type Read = Pick<ImageDocument, 'groups' | 'lines' | 'reads' | 'failure' | 'nothingFound'>;

export function resultOf(page: Read): PageResult {
	const { groups, lines, reads = [] } = page;
	const failed = !!page.failure || reads.some(({ status }) => status === 'error');
	if (groups.length === 0) return failed ? 'failed' : foundNothing(page) ? 'read' : 'unread';
	const cut = reads.some(({ status }) => status === 'incomplete' || status === 'stopped');
	return failed || cut || lines.some(({ complete }) => !complete) ? 'partly' : 'read';
}

/** The page was read, and there is no text on it. */
export const foundNothing = ({ groups, nothingFound, reads = [] }: Read): boolean =>
	groups.length === 0 && (!!nothingFound || reads.some(({ status }) => status === 'done'));

/** Whether reading the volume reads this page: not where that would only repeat it, or undo a person's work. */
export function wantsReading(page: ImageDocument): boolean {
	const result = resultOf(page);
	if (result !== 'partly') return result !== 'read';
	return (
		!page.lines.some(({ edited }) => edited) && !page.reads?.some((r) => r.status === 'incomplete')
	);
}
