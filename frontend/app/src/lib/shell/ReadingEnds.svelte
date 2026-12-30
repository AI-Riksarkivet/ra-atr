<script lang="ts">
	// Says that a reading has come to its end. Whoever has the page before them sees its text, and a screen reader says
	// how much of it there is; they hear of the text that was there before, which they can compare it with. Whoever is
	// elsewhere meanwhile gets a notice, with the way there, and in another window one of the computer's. A reading that
	// ended with an earlier visit is offered to go on.
	import { untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { toast } from '@ui-kit/core/toast';
	import { pagePath, volumePath } from '#lib/addresses.ts';
	import { amountOf } from '#lib/amounts.ts';
	import { engine } from '#lib/engine/engine.svelte.ts';
	import { failureInWords } from '#lib/engine/failure-in-words.ts';
	import { foundNothing, resultOf } from '#lib/engine/page-status.ts';
	import { reading } from '#lib/engine/reading.svelte.ts';
	import { getLocale, t } from '#lib/i18n.svelte.ts';
	import { library, type Volume } from '#lib/library/library.svelte.ts';
	import { opened } from '#lib/opened.ts';
	import { numberOf } from '#lib/scans/pages.ts';
	import type { ImageDocument } from '#lib/types.ts';
	import { tellChange } from '#lib/workspace/change-notice.svelte.ts';
	import { comparing } from '#lib/workspace/comparing.svelte.ts';
	import { bell } from './bell.svelte.ts';
	import { keepOwed, tellBrokenOff } from './broken-off.ts';
	import { endingOf, guessesInWords } from './ending.ts';
	import { engineDialog } from './engine-dialog.svelte.ts';
	import { volumeActions } from './volume-actions.svelte.ts';

	/** A table may lack this share of its lines' words before that is said: some are only read otherwise. */
	const MAY_LOSE = 0.1;

	/**
	 * Each takes the place of the one before, of which nothing is left in it. It stays this long, in milliseconds, and waits
	 * for a person who has another tab open.
	 */
	const notice = {
		id: 'reading-ended',
		duration: 10_000,
		description: undefined,
		action: undefined,
		cancel: undefined,
	};

	let said = $state('');

	function whatIsOn(page: ImageDocument): string {
		if (foundNothing(page)) return t('text.nothing');
		if (page.groups.length === 0) return '';
		return t('read.done', {
			regions: amountOf('regions', page.groups.length),
			lines: amountOf('lines', page.lines.length),
		});
	}

	$effect(() => {
		const page = reading.done.at(-1);
		untrack(() => {
			const isRead = page && !reading.stopped && !reading.setbackOf(page);
			said = isRead && page === opened.page ? whatIsOn(page) : '';
		});
	});

	/** The volume that all of the pages are of. */
	function volumeOf(pages: readonly ImageDocument[]): Volume | undefined {
		const volume = library.volumeOf(pages[0]);
		return pages.every(({ volumeId }) => volumeId === volume?.id) ? volume : undefined;
	}

	/** To the page that was read, or the volume; undefined where the person is there, or there is more than one. */
	function wayTo(pages: readonly ImageDocument[]): (() => void) | undefined {
		if (pages.length === 1) return () => void goto(resolve(pagePath(pages[0])));
		const volume = volumeOf(pages);
		const isThere = opened.volumeId === volume?.id && !opened.page;
		return volume && !isThere ? () => void goto(resolve(volumePath(volume.id))) : undefined;
	}

	/** To how the readings compare, where several pages of a volume have had a text before. */
	function comparisonOf(pages: readonly ImageDocument[]) {
		const volume = volumeOf(pages);
		const isAny = pages.length > 1 && pages.some((page) => library.versionsOf(page).length > 0);
		if (!volume || !isAny) return;
		return { label: t('accuracy'), onClick: () => volumeActions.ask('accuracy', volume) };
	}

	function tell(): void {
		const { done, stopped } = reading;
		if (engine.phase === 'failed') {
			const { trouble } = engine.failure ?? {};
			const why = t(trouble ? `trouble.${trouble}` : 'engine.failed');
			// An open volume says so itself, with what can be done about it.
			const show = opened.volume ? undefined : () => engineDialog.show();
			bell.ring({ title: t('ended.broken'), body: why, onpress: show });
			if (show) toast.error(why, { ...notice, action: { label: t('show'), onClick: show } });
			return;
		}
		if (stopped) {
			const kept = opened.page && reading.setbackOf(opened.page)?.why === 'stopped';
			if (kept) toast(t('setback.stopped'), { ...notice, duration: undefined });
			return;
		}
		const [first] = done;
		if (!first) return;
		const { kind, title, description } = endingOf(
			done.map((page) => ({
				number: numberOf(page),
				result: resultOf(page),
				setback: reading.setbackOf(page)?.why,
				why: failureInWords(page) || undefined,
				guesses: reading.guessesIn(page),
			})),
		);
		const go = wayTo(done);
		const about = [volumeOf(done)?.title, description].filter(Boolean).join('. ');
		bell.ring({ title, body: about, onpress: go });
		if (done.length === 1 && first === opened.page) {
			const { lost, of } = reading.lostIn(first) ?? { lost: 0, of: 0 };
			if (lost > of * MAY_LOSE) {
				const amounts = { n: lost.toLocaleString(getLocale()), of: of.toLocaleString(getLocale()) };
				tellChange(first, t('table.lost', amounts), t('table.lost.about'));
			}
			const leftOut = guessesInWords(reading.guessesIn(first));
			if (leftOut) toast(leftOut, { ...notice, description: t('guesses.about') });
			const former = reading.formerOf(first);
			if (!former) return;
			const compare = () => comparing.with(first, former);
			// Who compares has the new text beside another one already, which is to be the former.
			if (comparing.isOn) compare();
			else
				toast(t('version.kept'), {
					...notice,
					action: { label: t('version.compare'), onClick: compare },
				});
			return;
		}
		const show = go && { label: t('show'), onClick: go };
		const compare = comparisonOf(done);
		toast[kind](title, {
			...notice,
			description,
			action: show ?? compare,
			cancel: show && compare,
		});
	}

	$effect(() => keepOwed(reading.owed));
	$effect(() => {
		if (library.restored) untrack(() => void tellBrokenOff());
	});

	let wasBusy = false;
	$effect(() => {
		const { busy } = reading;
		untrack(() => {
			if (wasBusy && !busy) tell();
			wasBusy = busy;
		});
	});
</script>

<p class="sr-only" role="status">{said}</p>
