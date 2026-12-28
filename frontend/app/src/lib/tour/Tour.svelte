<script lang="ts">
	// Shows a person round on the app's own letter. A box beside each thing says what to do with it, sees when that has
	// been done, and waits until the person wants to go on. What it is about has a frame. Nothing is done for them, and
	// nothing of the page is covered that the step is about. While they are elsewhere the box waits for them to come back.
	import { tick, untrack } from 'svelte';
	import type { Attachment } from 'svelte/attachments';
	import { resolve } from '$app/paths';
	import { Button } from '@ui-kit/core/button';
	import { Check } from '@lucide/svelte';
	import { getLocale, t } from '#lib/i18n.svelte.ts';
	import { isCovered, keyIn, keyOf, takesKeys, TOUR_KEYS } from '#lib/keys.ts';
	import { EXAMPLES, EXAMPLES_ID } from '#lib/library/examples.ts';
	import type { TextView } from '#lib/workspace/text-view.svelte.ts';
	import { pointOut, type Place } from './point-out.ts';
	import { lineOf, Round, SOUGHT, type StepName } from './round.svelte.ts';
	import { tour } from './tour.svelte.ts';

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
	$effect(() => () => tour.end());

	const row = $derived(`[data-line="${lineOf(view)}"]`);
	/**
	 * Under the third line, between where the lines of the letter end and the column that says how sure the model was. Where
	 * that is too narrow the box stands in the corner, as the app's notices do.
	 */
	const inText = $derived<Place>({ at: row, least: 650 });
	/** Not under the button itself: it sticks to the edge, and Chrome paints what is placed by such a one beside its place. */
	const underTools: Place = { at: '[role=toolbar]' };
	const places = $derived<Record<StepName, Place>>({
		point: inText,
		correct: { ...inText, about: `${row} [data-word="0"]` },
		unsure: inText,
		search: { about: '[data-text-search]', at: '[data-text-search]' },
		export: { ...underTools, about: '[data-action=export]' },
	});
	const place = $derived(step ? places[step] : underTools);
	let isPlaced = $state(false);
	$effect(() => {
		if (isHere && !isExporting) return pointOut(place, (is) => (isPlaced = is));
	});

	const words = $derived(
		step === 'correct'
			? EXAMPLES[0]!.try[getLocale()]
			: t(`tour.${step ?? 'own'}`, { word: SOUGHT }),
	);

	/** The person came here with the keyboard, and is told its way. */
	let isByKey = $state(false);
	let hasBegun = false;
	const begin: Attachment<HTMLElement> = (box) => {
		if (hasBegun) return;
		hasBegun = true;
		box.focus({ preventScroll: true });
		isByKey = box.matches(':focus-visible');
	};

	async function next(): Promise<void> {
		round.next(view);
		await tick();
		// Where that is a field it can be written in at once, and a button can be pressed with Enter.
		if (place.about) document.querySelector<HTMLElement>(place.about)?.focus();
	}

	function onkeydown(e: KeyboardEvent): void {
		const key = keyIn(TOUR_KEYS, e);
		if (!key || e.defaultPrevented || !isHere || isCovered()) return;
		// An empty field has no use for Escape.
		if (key === 'next' && (!step || takesKeys(e.target))) return;
		e.preventDefault();
		if (key === 'end') tour.end();
		else void next();
	}
</script>

<!-- After what has the keyboard, and before the page. -->
<svelte:document {onkeydown} />

{#if isHere && !isExporting}
	<section
		class={[
			// It is there at once. WebKit leaves a transition at its beginning on what is placed by another element: the box
			// would stay unseen in the desktop app.
			'bg-popover text-popover-foreground shadow-float fixed z-40 flex w-80 flex-col gap-3 rounded-lg p-3 text-sm outline-none print:hidden',
			isPlaced
				? [
						'my-2 [position-anchor:--tour] [position-area:bottom_span-left] [position-try-fallbacks:flip-block] [position-visibility:always]',
						place.at === row && 'mr-24',
						place.at === underTools.at && 'mr-4',
					]
				: 'right-6 bottom-11',
		]}
		aria-label={t('tour')}
		tabindex="-1"
		data-tour={step ?? 'own'}
		{@attach begin}
	>
		<div class="flex flex-col gap-1.5 leading-5" aria-live="polite">
			<p>{words}</p>
			{#if isByKey && (step === 'point' || step === 'correct' || step === 'search')}
				<p class="text-muted-foreground text-xs leading-4">{t(`tour.${step}.keys`)}</p>
			{/if}
		</div>
		<div class="flex items-center gap-1">
			{#if step}
				<span class="text-muted-foreground flex items-center gap-1.5 text-xs tabular-nums">
					{t('n.of', { n: round.number, total: round.total })}
				</span>
			{/if}
			<span class="text-success flex items-center gap-1 px-1.5 text-xs" aria-live="polite">
				{#if round.isDone}<Check class="size-3.5" aria-hidden="true" />{t('done')}{/if}
			</span>
			<Button
				variant="ghost"
				size="sm"
				class="ml-auto"
				aria-keyshortcuts={keyOf(TOUR_KEYS.end)}
				onclick={() => tour.end()}
				data-tour-action="end">{t(step ? 'tour.end' : 'close')}</Button
			>
			{#if step}
				<Button
					variant={round.isDone ? 'default' : 'secondary'}
					size="sm"
					aria-keyshortcuts={keyOf(TOUR_KEYS.next)}
					onclick={next}
					data-tour-action="next">{t(round.isDone ? 'tour.next' : 'tour.skip')}</Button
				>
			{:else}
				<Button size="sm" href={resolve('/')} data-tour-action="start">{t('tour.start')}</Button>
			{/if}
		</div>
	</section>
{/if}
