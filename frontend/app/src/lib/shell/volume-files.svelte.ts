/** A volume as a file of its own (library/volume-file.ts): saving it, and opening it here or on another computer. */
import { fileName, isWorkedOn } from '@ra-atr/document';
import { toast } from '@ui-kit/core/toast';
import { SvelteSet } from 'svelte/reactivity';
import { amountOf, listOf } from '#lib/amounts.ts';
import { saveFile } from '#lib/computer.ts';
import type { AnyFile } from '#lib/disk-file.ts';
import { resultOf } from '#lib/engine/page-status.ts';
import { reading } from '#lib/engine/reading.svelte.ts';
import { getLocale, t } from '#lib/i18n.svelte.ts';
import { library, nameOfFile, titleOf, type Volume } from '#lib/library/library.svelte.ts';
import type { KeptPage } from '#lib/library/shelf.ts';
import {
	readVolume,
	VOLUME_FILE,
	writeVolume,
	type SavedScan,
	type SavedVolume,
} from '#lib/library/volume-file.ts';
import { note } from '#lib/log/note.ts';
import { byScan } from '#lib/scans/pages.ts';
import { atWork } from './at-work.svelte.ts';
import { ask } from './question.svelte.ts';
import { whileOpening } from './while-opening.ts';

/** The volumes whose files are being made. */
const saving = new SvelteSet<Volume>();

/** Its pictures are read for that one after the other: until the last one, it cannot be removed. */
export const isBeingSaved = (volume: Volume): boolean => saving.has(volume);

/** Save it as one file, with all that is on its pages, and say how that goes. */
export async function saveVolume(volume: Volume): Promise<void> {
	if (isBeingSaved(volume)) return;
	saving.add(volume);
	const name = titleOf(volume);
	/** One takes the place of the other, of which nothing is left in it. */
	const notice = {
		id: `saving-${volume.id}`,
		description: undefined,
		duration: undefined,
		action: undefined,
	};
	/** The scans whose pictures could not be had. */
	const without: string[] = [];
	async function* scans(): AsyncGenerator<SavedScan> {
		const total = byScan(volume.pages).length;
		let [done, said] = [0, 0];
		const say = (percent: number) =>
			toast.loading(t('volume.saving', { name }), {
				...notice,
				description: `${percent} %`,
				duration: Infinity,
			});
		// The first may keep it waiting: files that were opened just now are copied before.
		say(0);
		for await (const saved of library.scansOf(volume)) {
			const percent = Math.floor((100 * done++) / total);
			if (percent > said) say(percent);
			said = percent;
			if (saved.isMissing) without.push(String(saved.scan.pageNumber));
			yield saved;
		}
	}
	const facts = { kind: volume.kind, pages: volume.pages.length };
	let began = performance.now();
	try {
		const file = {
			name: `${fileName(nameOfFile(volume))}${VOLUME_FILE}`,
			type: 'application/octet-stream',
			bytes: () => {
				// The person has said where to.
				began = performance.now();
				return writeVolume(library.keptVolume(volume), scans());
			},
		};
		const saved = await atWork.writing(() => saveFile(file, { quietly: true }));
		if (!saved) return;
		const { action } = saved;
		note('info', 'volume.save', 'A volume was saved as a file', {
			facts: { ...facts, outcome: 'saved', missing: without.length },
			took: performance.now() - began,
		});
		if (without.length === 0)
			toast.success(t('volume.saved'), {
				...notice,
				description: t(`volume.saved.${volume.kind}`, {
					host: volume.origin ? new URL(volume.origin.address).host : '',
				}),
				duration: 10_000,
				action,
			});
		else {
			const pages = listOf(without);
			toast.warning(amountOf('volume.saved.without', without.length, { pages }), {
				...notice,
				action,
			});
		}
	} catch (error) {
		note('error', 'volume.save', 'A volume could not be saved as a file', {
			facts: { ...facts, outcome: 'failed' },
			took: performance.now() - began,
			error,
		});
		toast.error(t('volume.notSaved'), { ...notice, description: String(error) });
	} finally {
		saving.delete(volume);
	}
}

/**
 * Open the volume that was saved as this file; rejects with a `VolumeFileError` where there is none in it. Null when the
 * same volume is open here and the person has kept that one.
 */
export async function openVolume(file: AnyFile): Promise<Volume | null> {
	const saved = await whileOpening(file.name, (say) =>
		readVolume(file, (share) => say(`${Math.floor(100 * share)} %`)),
	);
	const open = library.volume(saved.volume.id);
	if (open) {
		if (!(await mayReplace(open, saved))) return null;
		reading.leave(open);
	}
	// Of the pictures the library tells, which lets the person choose them once more.
	const lacks = lacking(saved, 'texts', 'versions');
	if (lacks.length > 0)
		toast.warning(t('saved.notWhole'), {
			description: lacks.join(' '),
			// It is gone when the person has seen it.
			duration: Infinity,
		});
	return library.addSaved(saved);
}

/** What the file lacks of these, each in a sentence. */
const lacking = ({ missing }: SavedVolume, ...of: (keyof SavedVolume['missing'])[]): string[] =>
	of.flatMap((what) => {
		const pages = missing[what].map(String);
		return pages.length > 0
			? amountOf(`saved.without.${what}`, pages.length, { pages: listOf(pages) })
			: [];
	});

/** Whether the volume that is open may give way to the one in the file. Asks when there is something to lose. */
async function mayReplace(open: Volume, saved: SavedVolume): Promise<boolean> {
	const { at, scans, missing } = saved;
	const here = workOn(open.pages);
	// The examples come read already, and can be had again.
	const isUntouched = here.read === 0 || (open.kind === 'examples' && here.seen === 0);
	if (isUntouched && missing.pictures.length === 0) return true;
	const lacks = lacking(saved, 'texts', 'versions', 'pictures');
	const there = workOn(scans.flatMap(({ right, ...first }) => [first, ...(right ? [right] : [])]));
	return ask({
		title: t('volume.replace.title', { name: titleOf(open) }),
		body: t('volume.replace.body', {
			here: inWords(here),
			there: inWords(there),
			at: at.toLocaleString(getLocale(), { dateStyle: 'medium', timeStyle: 'short' }),
		}),
		warning: lacks.length > 0 ? `${t('saved.notWhole')}. ${lacks.join(' ')}` : undefined,
		yes: t('volume.replace'),
		destructive: true,
	});
}

interface Work {
	/** Pages, if only in part. */
	read: number;
	/** Lines that a person has corrected, or found right. */
	seen: number;
}

const workOn = (pages: readonly KeptPage[]): Work => ({
	read: pages.filter((page) => ['read', 'partly'].includes(resultOf(page))).length,
	seen: pages.flatMap(({ lines }) => lines).filter(isWorkedOn).length,
});

const inWords = ({ read, seen }: Work): string =>
	`${amountOf('pages.read', read)}, ${amountOf('lines.seen', seen)}`;
