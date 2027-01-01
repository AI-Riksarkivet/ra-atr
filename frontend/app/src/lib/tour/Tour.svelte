<script lang="ts">
	// Shows a person round on the app's own letter. A box beside each thing says what to do with it, sees when that has
	// been done, and waits until the person wants to go on. What it is about has a frame. Nothing is done for them, and
	// nothing of the page is covered that the step is about. While they are elsewhere the box waits for them to come back.
	import { tick, untrack } from 'svelte';
	import { getLocale, t } from '#lib/i18n.svelte.ts';
	import { isCovered, keyIn, takesKeys, TOUR_KEYS } from '#lib/keys.ts';
	import { EXAMPLES, EXAMPLES_ID } from '#lib/library/examples.ts';
	import type { TextView } from '#lib/workspace/text-view.svelte.ts';
	import type { Place } from './point-out.ts';
	import { lineOf, MORE, Round, SOUGHT, type StepName } from './round.svelte.ts';
	import { tour } from './tour.svelte.ts';
	import TourBox from './TourBox.svelte';

	interface Props {
		/** The text of the page that is open. */
		view: TextView;
		/** The window that saves it as a file is open. */
		isExporting: boolean;
		/** The page's scan is being cut or turned: its text is not there. */
		isArranging: boolean;
	}
	let { view, isExporting, isArranging }: Props = $props();

	const isHere = $derived(
		!isArranging && view.page.volumeId === EXAMPLES_ID && view.page.pageNumber === 1,
	);
	const round = untrack(() => new Round(view));
	const { step } = $derived(round);
	$effect(() => {
		if (isHere) round.look(view, isExporting);
	});
	// Whoever leaves the open pages for the gallery or the start page is not met by it again.
	$effect(() => () => {
		if (!tour.isOn) tour.end();
	});

	const row = $derived(`[data-line="${lineOf(view)}"]`);
	/**
	 * Under the third line, between where the lines of the letter end and the column that says how sure the model was. Where
	 * that is too narrow the box stands in the corner, as the app's notices do.
	 */
	const inText = $derived<Place>({ at: row, least: 650 });
	/** Under the whole bar, clear of the frame round the button. */
	const underTools: Place = { at: '[role=toolbar]' };
	const places = $derived<Record<StepName, Place>>({
		point: inText,
		correct: { ...inText, about: `${row} [data-word="0"]` },
		unsure: inText,
		search: { about: '[data-text-search]', at: '[data-text-search]' },
		look: { ...underTools, about: '[data-tool=layers]' },
		export: { ...underTools, about: '[data-action=export]' },
	});
	const place = $derived(step ? places[step] : underTools);

	const words = $derived(
		step === 'correct'
			? EXAMPLES[0]!.try[getLocale()]
			: t(`tour.${step ?? 'on'}`, { word: SOUGHT }),
	);

	/** The person came here with the keyboard, and is told its way. */
	let isByKey = $state(false);
	let hasBegun = false;
	const begin = (box: HTMLElement): void => {
		if (hasBegun) return;
		hasBegun = true;
		box.focus({ preventScroll: true });
		isByKey = box.matches(':focus-visible');
	};

	async function next(): Promise<void> {
		if (!step) return tour.goOn(round.total);
		round.next(view);
		await tick();
		// Where that is a field it can be written in at once, and a button can be pressed with Enter.
		if (place.about) document.querySelector<HTMLElement>(place.about)?.focus();
	}

	function onkeydown(e: KeyboardEvent): void {
		const key = keyIn(TOUR_KEYS, e);
		if (!key || e.defaultPrevented || !isHere || isCovered()) return;
		// An empty field has no use for Escape.
		if (key === 'next' && takesKeys(e.target)) return;
		e.preventDefault();
		if (key === 'end') tour.end();
		else void next();
	}
</script>

<!-- After what has the keyboard, and before the page. -->
<svelte:document {onkeydown} />

{#if isHere && !isExporting}
	<TourBox
		name={step ?? 'on'}
		{words}
		keys={isByKey && (step === 'point' || step === 'correct' || step === 'search')
			? t(`tour.${step}.keys`)
			: undefined}
		{place}
		class="[position-area:bottom_span-left] {place.at === row
			? 'mr-24'
			: place.at === underTools.at
				? 'mr-4'
				: ''}"
		count={step ? { n: round.number, total: round.total + MORE.length } : undefined}
		isDone={round.isDone || !step}
		onnext={next}
		onbegin={begin}
	/>
{/if}
