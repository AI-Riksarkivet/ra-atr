/**
 * The way through the tour: what there is to do on the app's own letter, one thing after the other, and whether the
 * person has done it. `Tour.svelte` says it, beside the thing that it is about.
 */
import { comparing } from '#lib/workspace/comparing.svelte.ts';
import { largeTable } from '#lib/workspace/large-table.svelte.ts';
import { look } from '#lib/workspace/look.svelte.ts';
import { stateOf } from '#lib/workspace/text-filter.ts';
import type { TextView } from '#lib/workspace/text-view.svelte.ts';

/** What the model read where the letter's second line begins with “Älskade”. */
const MISREAD = 'Ålstrade ';
/** A word that stands on the letter in several places, to be searched for. */
export const SOUGHT = 'eder';
/** What there is to do after the letter, on the search page (`TourOn.svelte`). */
export const MORE = ['everywhere', 'by', 'replace', 'model'] as const;

interface Since {
	/** The line that was chosen as the step began. */
	from: number | null;
	/** What was drawn on the page then. */
	marks: string;
	/** The window that saves a text as a file is open. */
	isExporting: boolean;
}
interface Step {
	/** There is something to do for it on the page as it is now. */
	canBe: (view: TextView) => boolean;
	isDone: (view: TextView, since: Since) => boolean;
}

const second = ({ page, places }: TextView) => page.lines.find(({ id }) => places.get(id) === 2);
const hasText = ({ places }: TextView): boolean => places.size > 0;
const isMisread = (view: TextView): boolean => !!second(view)?.text.startsWith(MISREAD);

const STEPS = {
	/** Point at the text: what the pointer is on is lit on the page, and the other way round. */
	point: {
		canBe: hasText,
		isDone: ({ focus }) => focus.hoveredLine !== null || focus.chosenLine !== null,
	},
	/** Put a word right. */
	correct: { canBe: isMisread, isDone: (view) => !isMisread(view) },
	/** Go on to a line that the model was unsure of: with a key, or by choosing one. */
	unsure: {
		canBe: ({ isInDoubt }) => isInDoubt,
		isDone: ({ focus, isInDoubt, page }, { from }) => {
			const chosen = page.lines.find(({ id }) => id === focus.chosenLine);
			const isNext = !!chosen && chosen.id !== from && stateOf(chosen) === 'unsure';
			return isNext || !isInDoubt;
		},
	},
	search: { canBe: hasText, isDone: ({ wanted, finds }) => wanted !== '' && finds.length > 0 },
	/** See what is drawn on the page, and change it. */
	look: { canBe: hasText, isDone: (_, { marks }) => marks !== look.marks.join() },
	export: { canBe: hasText, isDone: (_, { isExporting }) => isExporting },
} satisfies Record<string, Step>;

export type StepName = keyof typeof STEPS;

export class Round {
	/** What there was to do as it began. A person who has been here before may have put the word right already. */
	readonly #steps: readonly StepName[];
	#at = $state(0);
	#isDone = $state(false);
	#from: number | null = null;
	#marks = look.marks.join();

	/** The text is shown as at first: all of it, line by line, with nothing chosen. */
	constructor(view: TextView) {
		comparing.end();
		largeTable.close();
		look.textAs = 'lines';
		look.tool = 'hand';
		view.showAll();
		view.clear();
		for (const { group } of view.blocks) view.fold(group.id, false);
		this.#steps = (Object.keys(STEPS) as StepName[]).filter((name) => STEPS[name].canBe(view));
	}

	/** What there is to do now; null when that was all of it. */
	get step(): StepName | null {
		return this.#steps[this.#at] ?? null;
	}
	/** Which one of them that is, from 1. */
	get number(): number {
		return this.#at + 1;
	}
	get total(): number {
		return this.#steps.length;
	}
	/** The person has done it. It stays so, whatever they do next. */
	get isDone(): boolean {
		return this.#isDone;
	}

	/** See whether the person has done now what there was to do. */
	look(view: TextView, isExporting: boolean): void {
		const { step } = this;
		if (!step || this.#isDone) return;
		this.#isDone = (STEPS[step] as Step).isDone(view, {
			from: this.#from,
			marks: this.#marks,
			isExporting,
		});
		// Its window lies over everything: it has been closed when the person sees this again.
		if (this.#isDone && step === 'export') this.next(view);
	}

	/** Go on to what can be done next. */
	next(view: TextView): void {
		// The rest is about the whole text again.
		if (this.step === 'search') view.query = '';
		do this.#at++;
		while (this.step && !STEPS[this.step].canBe(view));
		// What is chosen is shown beside what is found.
		if (this.step === 'search') view.clear();
		this.#isDone = false;
		this.#from = view.focus.chosenLine;
		this.#marks = look.marks.join();
	}
}

/** The line that the first steps are about, by its id; undefined where the page has no text. */
export const lineOf = (view: TextView): number | undefined =>
	(second(view) ?? view.page.lines[0])?.id;
