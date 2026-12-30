/** On to what the model was unsure of: the next line of the page and, once that has none left, the next page with one. */
import { toast } from '@ui-kit/core/toast';
import { goto } from '$app/navigation';
import { resolve } from '$app/paths';
import { certaintyOf } from '@ra-atr/document';
import type { PageTarget } from '@ra-atr/page-viewer';
import { pagePath } from '#lib/addresses.ts';
import { amountOf } from '#lib/amounts.ts';
import { outcomeOf } from '#lib/engine/outcome.svelte.ts';
import { reading } from '#lib/engine/reading.svelte.ts';
import { t } from '#lib/i18n.svelte.ts';
import { PAGE_KEYS } from '#lib/keys.ts';
import { library } from '#lib/library/library.svelte.ts';
import { numberOf } from '#lib/scans/pages.ts';
import type { ImageDocument } from '#lib/types.ts';
import { checkPage, mayCheck } from './check-page.ts';
import { look } from './look.svelte.ts';
import { roundOf } from './round.ts';
import { ALL_TEXT, unsureOn, type TextFilter } from './text-filter.ts';
import type { TextView } from './text-view.svelte.ts';

/** One notice, however often it is asked for. */
const NOTICE = 'unsure';

/** The person has heard that the open page has no unsure line left, and which page is the next with one. */
let isTold = false;
/** The page that they are led to, by its id. */
let ledTo: string | null = null;

interface Next {
	page: ImageDocument;
	/** How many lines there the model was unsure of. */
	lines: number;
}

/** All of the volume, those first that the person goes through (`round.ts`). */
function pagesBeside(page: ImageDocument): readonly ImageDocument[] {
	const volume = library.volumeOf(page);
	if (!volume) return [page];
	const round = roundOf(volume, page);
	return round ? [...new Set([...round, ...volume.pages])] : volume.pages;
}

/** The next page of the volume with an unsure line that is asked for; from the last one it is round to the first. */
function nextPage(from: ImageDocument, only: TextFilter): Next | undefined {
	const pages = pagesBeside(from);
	const at = pages.findIndex(({ id }) => id === from.id);
	for (const page of [...pages.slice(at + 1), ...pages.slice(0, at)]) {
		// Of one that is being read not all lines are there yet.
		const lines = reading.resultOf(page) === null ? 0 : unsureOn(page, only);
		if (lines > 0) return { page, lines };
	}
	return undefined;
}

/** Whether there is no text to go through on the page yet, or not all of it. */
const isUnread = (page: ImageDocument): boolean =>
	reading.resultOf(page) === null || ['unread', 'failed', 'noPicture'].includes(outcomeOf(page));

/** Why there is nothing to go on to on the page. */
function whyNone(page: ImageDocument, isVolumeDone: boolean): string {
	const isEmpty = page.lines.length === 0;
	if (!isEmpty && page.lines.every((line) => certaintyOf(line) === null))
		return t('unsure.unknown');
	if (isVolumeDone) return t('unsure.none.volume');
	if (isEmpty && isUnread(page)) return t('text.none');
	// A search or the filter hides those that the page has still.
	return t(unsureOn(page) > 0 ? 'unsure.none.shown' : 'unsure.none');
}

function nextInWords({ page, lines }: Next, from: ImageDocument): string {
	const [key] = PAGE_KEYS.check.press;
	// Which side of another scan it is will be seen there. From one side of this one it is the other.
	const isBeside = page.pageNumber === from.pageNumber;
	const name = isBeside ? numberOf(page) : String(page.pageNumber);
	return amountOf('unsure.next', lines, { key, page: name });
}

/** Say that no unsure line is left. Whoever has gone through the page can say there that it is right. */
function tell({ page, narrowed }: TextView, only: TextFilter, next: Next | undefined): void {
	const pages = pagesBeside(page);
	const isDone = unsureOn(page) === 0;
	const isHidden = !next && only !== ALL_TEXT && !!nextPage(page, ALL_TEXT);
	const hasNone = !next && !isHidden && isDone && pages.length > 1;
	const unread = hasNone ? pages.filter(isUnread).length : 0;
	// Of a volume that nobody has had read there is nothing to say yet.
	const isVolumeDone = hasNone && unread < pages.length;
	const more = (): string | undefined => {
		if (next) return nextInWords(next, page);
		if (isHidden) return t('unsure.hidden');
		return isVolumeDone && unread > 0 ? amountOf('unsure.unread', unread) : undefined;
	};
	const isLeft = isDone && !narrowed && mayCheck(page) && outcomeOf(page) !== 'checked';
	toast(whyNone(page, isVolumeDone), {
		id: NOTICE,
		description: more(),
		duration: next ? 10_000 : undefined,
		action: isLeft ? { label: t('page.check'), onClick: () => checkPage(page) } : undefined,
	});
}

/**
 * On to the next unsure line. No page is left without a word: where it has none left the person hears that, and which
 * page is next. When they ask once more they are led there.
 */
export function checkOn(view: TextView): PageTarget | null {
	const to = view.checkOn();
	if (view.isInDoubt) return to;
	// The filter stays on from page to page, a search does not.
	const only = view.isCompared ? ALL_TEXT : look.only;
	const next = nextPage(view.page, only);
	if (next && isTold && to === null) {
		ledTo = next.page.id;
		void goto(resolve(pagePath(next.page)), { replace: true, reset: false });
		return null;
	}
	tell(view, only, next);
	isTold = true;
	// Its picture is on its way while the person makes up their mind.
	if (next) void library.picture(next.page);
	return to;
}

/** A page is open. Where the person was led there, its first unsure line is chosen. */
export function arrive(view: TextView): void {
	const isLed = ledTo === view.page.id;
	ledTo = null;
	isTold = false;
	// What was said of the last page is not so of this one.
	toast.dismiss(NOTICE);
	if (isLed) view.checkOn();
}
