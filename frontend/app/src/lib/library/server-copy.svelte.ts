/**
 * The copy on this app's own server of what is read on the archive's volumes, where the app runs with that server: a
 * volume that is opened gets what is there, and what is read or corrected goes there a moment later.
 */
import { isSeen, scanRect, wholeOf } from '@ra-atr/document';
import { fetchTranscriptions, saveTranscriptions, type TranscriptionGroup } from '#lib/api.ts';
import { note } from '#lib/log/note.ts';
import { moveText, type Reading } from '#lib/scans/move-text.ts';
import { byScan } from '#lib/scans/pages.ts';
import type { ImageDocument, Line, LineGroup, Rect } from '#lib/types.ts';
import { library, type Volume } from './library.svelte.ts';

/** Changes are gathered this long before they are sent. */
const WAIT = 2000;

class ServerCopy {
	/** Whether there is a server to keep one. */
	on = $state(false);
	saving = $state(false);
	/** When the last change was kept there. */
	savedAt = $state<number | null>(null);
	error = $state<string | null>(null);

	#timers = new Map<string, ReturnType<typeof setTimeout>>();
	/** What was sent last, by volume: the same again is not sent. */
	#sent = new Map<string, string>();

	start(): void {
		this.on = true;
		library.onchange = ({ volumeId }) => {
			if (library.volume(volumeId)?.kind !== 'archive') return;
			clearTimeout(this.#timers.get(volumeId));
			this.#timers.set(
				volumeId,
				setTimeout(() => void this.#send(volumeId), WAIT),
			);
		};
	}

	/** Put what the server has on the scans that hold nothing, and are not being read. */
	async fill(volume: Volume): Promise<void> {
		if (!this.on || volume.kind !== 'archive') return;
		const groups = await fetchTranscriptions(volume.id).catch(() => []);
		const byNumber = Map.groupBy(groups, ({ page_number }) => page_number);
		for (const pages of byScan(volume.pages)) {
			const own = byNumber.get(pages[0].pageNumber);
			if (!own || pages.some(({ groups }) => groups.length > 0) || library.isRead(pages[0]))
				continue;
			const read = readingOf(own);
			const parts = pages.flatMap(({ part }) => part ?? []);
			const [{ scan } = { scan: null }] = parts;
			const readings = scan ? moveText([{ ...read, part: wholeOf(scan) }], parts) : [read];
			pages.forEach((page, i) => Object.assign(page, readings[i]));
			// Next time the volume is opened from what this browser keeps.
			library.keep(pages[0]);
		}
	}

	async #send(volumeId: string): Promise<void> {
		const volume = library.volume(volumeId);
		if (!volume) return;
		const groups = volume.pages.flatMap((page) => savedGroups(library.settled(page)));
		const sent = JSON.stringify(groups);
		if (groups.length === 0 || sent === this.#sent.get(volumeId)) return;
		this.saving = true;
		try {
			await saveTranscriptions(volumeId, volume.reference ?? '', groups);
			this.#sent.set(volumeId, sent);
			this.savedAt = Date.now();
			this.error = null;
		} catch (error) {
			note('warning', 'copy.send', 'What was read could not be sent to the search server', {
				error,
			});
			this.error = (error as Error).message;
		} finally {
			this.saving = false;
		}
	}
}

/**
 * The page as the server keeps it: its finished lines, where they stand on the scan. A page with a block of the page
 * reader's is left out: the server's format has a box for every line and no place for a block's class, so the block would
 * come back as lines stacked on each other in places the model never gave. Of a region that a person has written on a page
 * that was read line by line, the same holds: only that one is left out.
 */
function savedGroups(page: ImageDocument): TranscriptionGroup[] {
	if (page.groups.some(({ reader, model }) => reader && model)) return [];
	const lines = new Map(page.lines.map((line) => [line.id, line]));
	const onScan = (rect: Rect): Rect => (page.part ? scanRect(page.part, rect) : { ...rect });
	return page.groups.flatMap(({ name, rect, lineIds, reader }) => {
		if (reader) return [];
		const done = lineIds
			.map((id) => lines.get(id)!)
			.filter(({ complete, text }) => complete && text.trim() !== '');
		if (done.length === 0) return [];
		return {
			page_number: page.pageNumber,
			group_name: name,
			group_rect: rect ? onScan(rect) : { x: 0, y: 0, w: 0, h: 0 },
			lines: done.map((line, i) => {
				const { x, y, w, h } = line.bbox;
				return {
					line_index: i,
					bbox: onScan({ x, y, w, h }),
					text: line.text,
					// The model was so sure of what it had read, and not of what a person says.
					confidence: isSeen(line) ? 1 : line.confidence,
					source: line.edited && line.partly !== 'listed' ? 'human' : 'htr',
					contributor: '',
				};
			}),
		};
	});
}

/** What the server has of a scan, as if it had been read here. */
function readingOf(saved: readonly TranscriptionGroup[]): Reading {
	const lines: Line[] = [];
	const groups = saved.map(({ group_name, group_rect, lines: own }, i): LineGroup => {
		const inOrder = own.toSorted((a, b) => a.line_index - b.line_index);
		const lineIds = inOrder.map(({ bbox, text, confidence, source }) => {
			const id = lines.length;
			lines.push({
				id,
				bbox: { ...bbox, confidence },
				text,
				confidence,
				complete: true,
				...(source === 'human' ? { edited: true } : {}),
			});
			return id;
		});
		const rect = group_rect.w > 0 ? group_rect : undefined;
		return { id: `group-${i + 1}`, name: group_name, lineIds, collapsed: false, rect };
	});
	return { groups, lines, groupCounter: groups.length, lineCounter: lines.length };
}

export const serverCopy = new ServerCopy();
