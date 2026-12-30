/**
 * A reading that ended because the app was closed, or crashed: which pages were still to be read is kept from page to
 * page, and the next visit offers to go on with them.
 */
import { toast } from '@ui-kit/core/toast';
import { amountOf } from '#lib/amounts.ts';
import { reading, type Owed } from '#lib/engine/reading.svelte.ts';
import { t } from '#lib/i18n.svelte.ts';
import { keep, recallJson } from '#lib/kept.ts';
import { library, titleOf } from '#lib/library/library.svelte.ts';
import type { ImageDocument } from '#lib/types.ts';
import { readPages } from '#lib/workspace/read.ts';

const KEPT = 'ra-atr-still-to-read';
/** A window has this for as long as it has pages to read: what is kept then is no reading that was broken off. */
const LOCK = 'ra-atr-reads';
const NOTICE = 'broken-off';

/** Ids of pages: those that were asked for one by one, and those that were asked for with their volume. */
interface Kept {
	picked: string[];
	others: string[];
}

/** This window has had something to read: from then on, what is kept is its own. */
let isOwn = false;
/** Gives the lock back, while this window has it. */
let letGo: (() => void) | null = null;

/** Keep what this window has still to read; nothing where it is done, or the person has stopped it. */
export function keepOwed(owed: readonly Owed[]): void {
	if (owed.length === 0 && !isOwn) return;
	if (!isOwn) {
		isOwn = true;
		toast.dismiss(NOTICE);
	}
	if (owed.length === 0) {
		keep(KEPT, undefined);
		letGo?.();
		letGo = null;
		return;
	}
	const idsOf = (wanted: boolean): string[] =>
		owed.flatMap(({ page, picked }) => (picked === wanted ? page.id : []));
	keep(KEPT, JSON.stringify({ picked: idsOf(true), others: idsOf(false) } satisfies Kept));
	if (letGo) return;
	const { promise, resolve } = Promise.withResolvers<void>();
	letGo = resolve;
	void navigator.locks?.request(LOCK, { mode: 'shared' }, () => promise).catch(() => {});
}

const pagesOf = (ids: unknown): ImageDocument[] =>
	(Array.isArray(ids) ? ids : [])
		.flatMap((id) => library.page(String(id)) ?? [])
		.filter((page) => !library.hasNoPicture(page));

/** Offer to go on with what an earlier visit had still to read, once its volumes are open. */
export async function tellBrokenOff(): Promise<void> {
	const kept = recallJson(KEPT) as Partial<Kept> | null;
	if (!kept) return;
	const locks = await navigator.locks?.query().catch(() => null);
	if (isOwn || locks?.held?.some(({ name }) => name === LOCK)) return;
	const picked = pagesOf(kept.picked);
	const others = reading.unread(pagesOf(kept.others));
	const all = [...picked, ...others];
	const forget = (): void => {
		if (!isOwn) keep(KEPT, undefined);
	};
	if (all.length === 0) return forget();
	const volumes = new Set(all.map((page) => library.volumeOf(page)!));
	const [volume] = volumes;
	const what = amountOf('unfinished', all.length);
	toast(t('unfinished.title'), {
		id: NOTICE,
		description: volumes.size === 1 ? `${titleOf(volume!)}. ${what}` : what,
		duration: Infinity,
		action: { label: t('unfinished.goOn'), onClick: () => void goOn(picked, others) },
		onDismiss: forget,
	});
}

async function goOn(
	picked: readonly ImageDocument[],
	others: readonly ImageDocument[],
): Promise<void> {
	if (picked.length > 0 && !(await readPages(picked, true))) return;
	if (others.length > 0) await readPages(others);
}
