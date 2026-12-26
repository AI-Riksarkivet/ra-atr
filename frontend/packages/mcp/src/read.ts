/** Reads a scan: sees which pages it shows, and has the model server read them. */
import { partsOf, partSize, wholeOf, type Part } from '@ra-atr/document';
import { arrangementFor } from '@ra-atr/reading';
import { findPages } from './finder.ts';
import type { PageReader } from './model-server.ts';
import { pixelsOf } from './pictures.ts';
import { isWhole, type Scan } from './scans.ts';
import { inWords } from './refusal.ts';
import { timed } from './telemetry.ts';
import type { Reading, ReadPage } from './wire.ts';

export type Side = 'left' | 'right';

export interface Ask {
	/** Only this page of an opening. */
	side?: Side | undefined;
	signal: AbortSignal;
	/** Called with how much has been written of all its pages. */
	onwritten?: ((characters: number) => void) | undefined;
}

/** The pages that the scan shows; the scan as it is where nobody can say. */
async function pagesIn(scan: Scan): Promise<{ parts: Part[]; note?: string }> {
	const whole = wholeOf(scan.size);
	try {
		const finding = await timed(
			'find pages',
			async () => findPages(await pixelsOf(await scan.small())),
			{ came: ({ kind }) => ({ 'ra_atr.scan.kind': kind }) },
		);
		const parts = partsOf(arrangementFor(finding), scan.size);
		return { parts: parts.length > 0 ? parts : [whole] };
	} catch (error) {
		console.error('ra-atr-mcp: the page finder', error);
		return {
			parts: [whole],
			note: 'The scan was read as it is, uncut: the network that tells one page from two could not be started.',
		};
	}
}

/** What came of a page, in numbers. */
function cameOf({ blocks, isComplete }: Pick<ReadPage, 'blocks' | 'isComplete'>) {
	const lines = blocks.reduce((sum, { lines }) => sum + lines.length, 0);
	const outcome = !isComplete ? 'incomplete' : lines === 0 ? 'nothing' : 'read';
	return { 'ra_atr.outcome': outcome, 'ra_atr.line_count': lines };
}

export async function readScan(
	scan: Scan,
	{ model, kind, read }: PageReader,
	{ side, signal, onwritten }: Ask,
): Promise<Reading> {
	const { parts, note } = await pagesIn(scan);
	// Whoever asks for a side of a scan with one page gets that page.
	const wanted = parts.filter((part) => !side || !part.side || part.side === side);
	const written = wanted.map(() => 0);
	const known = { 'gen_ai.request.model': model, 'ra_atr.engine': kind, 'ra_atr.device': 'server' };

	const readPart = async (part: Part, i: number): Promise<ReadPage> => {
		const size = partSize(part);
		const id = [scan.name, part.side].filter(Boolean).join('_');
		const answer = await timed(
			'read page',
			async () =>
				read(await timed('get picture', () => scan.picture(part)), {
					id,
					size,
					signal,
					onwritten: (characters) => {
						written[i] = characters;
						onwritten?.(written.reduce((sum, many) => sum + many, 0));
					},
				}),
			{ known, came: cameOf },
		);
		const { rect, turn, side } = part;
		return {
			side,
			part: isWhole(part) ? undefined : { rect, turn },
			...size,
			picture: scan.address(part),
			...answer,
		};
	};

	const reads = await Promise.allSettled(wanted.map(readPart));
	const failed = reads.filter((read) => read.status === 'rejected');
	// One page is better than none.
	if (failed.length === reads.length) throw failed[0]!.reason;
	const missing = reads.flatMap((read, i) =>
		read.status === 'rejected'
			? `The ${wanted[i]!.side} page is missing. ${inWords(read.reason) ?? 'Something went wrong with it.'}`
			: [],
	);
	return {
		scan: {
			name: scan.name,
			...scan.size,
			volume: scan.volume,
			picture: scan.address(wholeOf(scan.size)),
		},
		model,
		pages: reads.flatMap((read) => (read.status === 'fulfilled' ? read.value : [])),
		notes: [...(note ? [note] : []), ...missing],
	};
}
