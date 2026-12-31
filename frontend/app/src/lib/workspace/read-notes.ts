/** What there is to say of a page's reading beside its text: what it waits for, and what came in its way. */
import type { EnginePhase } from '#lib/engine/engine.svelte.ts';
import type { Failure } from '#lib/engine/failure.ts';
import type { PageStatus, Setback } from '#lib/engine/reading.svelte.ts';
import type { ImageDocument, PageRead } from '#lib/types.ts';

export type Note =
	/** What reads is being loaded for this page or is away, asks something, or cannot be started: see `EngineState`. */
	| { kind: 'engine' }
	/** The archive is away with its pictures, and the page waits for that. */
	| { kind: 'pictures' }
	/** Other pages are read before it. */
	| { kind: 'waiting' }
	/** `read`: which region of the page, or the page, could not be read; `kept`: its former text is there still. */
	| { kind: 'failed'; failure?: Failure; read?: PageRead; kept: boolean }
	/** The former text is there still, for this reason. Whoever stopped the reading is told so at once. */
	| { kind: 'setback'; why: Exclude<Setback['why'], 'stopped'> }
	/** The text is not all there is. */
	| { kind: 'stopped' | 'incomplete' }
	/** In so many of its lines words of the person's list were replaced, and nobody has seen to them since. */
	| { kind: 'listed'; lines: number }
	/** It was read a second time, since a part of it had been passed over, and so many words more came of it. */
	| { kind: 'gained'; words: number }
	/** It was read at this size, in pixels on its longer side: the page was too large for the graphics card. */
	| { kind: 'scaled'; side: number }
	/** The boxes that the model gave do not fit the writing. */
	| { kind: 'astray' }
	/** The model that read the page has not said where anything stands. `wasAsked`: it had been asked for it. */
	| { kind: 'placeless'; wasAsked: boolean };

/** It is about what reads, or where the pictures come from, and not about the page alone. */
export const isOfReading = ({ kind }: Note): boolean => kind === 'engine' || kind === 'pictures';

export function notesOn(
	page: ImageDocument,
	{
		status,
		setback,
		phase,
		picturesAway = false,
	}: {
		status: PageStatus;
		setback?: Setback;
		phase: EnginePhase;
		/** The archive that the page is from gives none now. */
		picturesAway?: boolean;
	},
): Note[] {
	const isWaiting = status === 'waiting';
	const engineHasSome =
		phase === 'asking' ||
		phase === 'failed' ||
		((phase === 'loading' || phase === 'away') && isWaiting);
	const notes: Note[] = engineHasSome ? [{ kind: 'engine' }] : [];
	if (isWaiting && !engineHasSome) notes.push({ kind: picturesAway ? 'pictures' : 'waiting' });
	if (isWaiting || status === 'reading') return notes;

	const { groups, reads = [], failure } = page;
	const failed = reads.filter((read) => read.status === 'error');
	const failures = [setback?.failure, failure, ...failed.map((read) => read.failure)];
	/** What is wrong with the engine is said once, where that is all there is to say. */
	const engineSaysIt =
		phase === 'failed' && failures.every((each) => each === undefined || each.trouble);
	if (setback?.failure && !engineSaysIt)
		notes.push({ kind: 'failed', failure: setback.failure, read: setback.tooLarge, kept: true });
	else if (setback && setback.why !== 'stopped') notes.push({ kind: 'setback', why: setback.why });
	if (!engineSaysIt) {
		for (const read of failed)
			notes.push({ kind: 'failed', failure: read.failure, read, kept: false });
		if (failure) notes.push({ kind: 'failed', failure, kept: false });
	}
	for (const cut of ['stopped', 'incomplete'] as const)
		if (reads.some((read) => read.status === cut)) notes.push({ kind: cut });
	const listed = page.lines.filter(({ partly }) => partly === 'listed').length;
	if (listed > 0) notes.push({ kind: 'listed', lines: listed });
	const gained = reads.find((read) => read.gained)?.gained;
	if (gained) notes.push({ kind: 'gained', words: gained });
	const side = reads.find((read) => read.scaledTo)?.scaledTo;
	if (side) notes.push({ kind: 'scaled', side });
	// Whoever has moved a box has seen to them.
	if (reads.some(({ astray }) => astray) && !groups.some(({ reshaped }) => reshaped))
		notes.push({ kind: 'astray' });
	const ofPage = reads.find(({ whole, status }) => whole && status === 'done');
	const found = groups.filter(({ readId }) => readId !== undefined && readId === ofPage?.id);
	if (found.length > 0 && !found.some(({ rect }) => rect))
		notes.push({ kind: 'placeless', wasAsked: !!ofPage?.prompt?.asRegions });
	return notes;
}
