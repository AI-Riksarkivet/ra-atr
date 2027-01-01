<script lang="ts">
	// The second part of the tour, on the search page: a word in all volumes, what else can be looked for, replacing it,
	// and the button in the header that chooses what reads.
	import { resolve } from '$app/paths';
	import { Button } from '@ui-kit/core/button';
	import { t } from '#lib/i18n.svelte.ts';
	import { isCovered, keyIn, takesKeys, TOUR_KEYS } from '#lib/keys.ts';
	import { find } from '#lib/search/find.svelte.ts';
	import { meaning } from '#lib/search/meaning.svelte.ts';
	import { replace } from '#lib/search/replace.svelte.ts';
	import { engineDialog } from '#lib/shell/engine-dialog.svelte.ts';
	import type { Place } from './point-out.ts';
	import { MORE, SOUGHT } from './round.svelte.ts';
	import { tour } from './tour.svelte.ts';
	import TourBox from './TourBox.svelte';

	// It begins with an empty field, and with words.
	replace.close();
	find.query = '';
	find.isForPictures = false;
	meaning.isOn = false;

	type Step = (typeof MORE)[number];
	let at = $state(0);
	const step = $derived<Step | undefined>(MORE[at]);

	/** It stays done, whatever the person does next. */
	let isDone = $state(false);
	$effect(() => {
		const does: Record<Step, boolean> = {
			everywhere: find.query.trim() !== '' && !!find.found?.pages.length,
			// There is only something to look at: two of the three want a download first.
			by: true,
			replace: replace.isOpen,
			model: engineDialog.open,
		};
		if (step && does[step]) isDone = true;
	});

	/** In the column, under what is done with the word: only the filter is covered. */
	const inColumn = (about: string): Place => ({ about, at: '[data-action=replace-open]' });
	const HEADER = 'button[data-engine]';
	const places: Record<Step, Place> = {
		everywhere: inColumn('[data-search-all]'),
		by: inColumn('[data-by-meaning]'),
		replace: inColumn('[data-action=replace-open]'),
		model: { about: HEADER, at: HEADER },
	};

	function next(): void {
		if (step === 'replace') replace.close();
		at++;
		isDone = false;
	}

	function onkeydown(e: KeyboardEvent): void {
		const key = keyIn(TOUR_KEYS, e);
		if (!key || e.defaultPrevented || isCovered()) return;
		if (key === 'next' && (!step || takesKeys(e.target))) return;
		e.preventDefault();
		if (key === 'end') tour.end();
		else next();
	}

	// Whoever leaves the page is not met by it again.
	$effect(() => () => tour.end());
</script>

<svelte:document {onkeydown} />

{#if step}
	<TourBox
		name={step}
		words={t(`tour.${step}`, { word: SOUGHT })}
		place={places[step]}
		class={step === 'model'
			? '[position-area:bottom_span-left]'
			: '[position-area:bottom_span-right]'}
		count={{ n: tour.before + at + 1, total: tour.before + MORE.length }}
		{isDone}
		onnext={next}
	/>
{:else}
	<section
		class="bg-popover text-popover-foreground shadow-float fixed right-6 bottom-11 z-40 flex w-80 flex-col gap-3 rounded-lg p-3 text-sm leading-5 print:hidden"
		aria-label={t('tour')}
		data-tour="own"
	>
		<p aria-live="polite">{t('tour.own')}</p>
		<div class="flex justify-end gap-1">
			<Button variant="secondary" size="sm" onclick={() => tour.end()} data-tour-action="end"
				>{t('close')}</Button
			>
			<Button size="sm" href={resolve('/')} data-tour-action="start">{t('tour.start')}</Button>
		</div>
	</section>
{/if}
