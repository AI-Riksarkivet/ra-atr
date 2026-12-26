<script lang="ts">
	// Says that a reading has come to its end. Whoever has the page before them sees its text, and a screen reader says
	// how much of it there is; they hear of the text that was there before, which they can compare it with. Whoever is
	// elsewhere meanwhile gets a notice, with the way there.
	import { untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { toast } from '@ui-kit/core/toast';
	import { pagePath, volumePath } from '#lib/addresses.ts';
	import { amountOf } from '#lib/amounts.ts';
	import { engine } from '#lib/engine/engine.svelte.ts';
	import { foundNothing, resultOf } from '#lib/engine/page-status.ts';
	import { reading } from '#lib/engine/reading.svelte.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import { library } from '#lib/library/library.svelte.ts';
	import { opened } from '#lib/opened.ts';
	import { numberOf } from '#lib/scans/pages.ts';
	import type { ImageDocument } from '#lib/types.ts';
	import { comparing } from '#lib/workspace/comparing.svelte.ts';
	import { endingOf } from './ending.ts';
	import { engineDialog } from './engine-dialog.svelte.ts';
	import { volumeActions } from './volume-actions.svelte.ts';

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

	/** To the page that was read, or the volume; undefined where the person is there, or there is more than one. */
	function wayTo(pages: readonly ImageDocument[]): (() => void) | undefined {
		const [first] = pages;
		if (pages.length === 1) return () => void goto(resolve(pagePath(first)));
		const isOne = pages.every(({ volumeId }) => volumeId === first.volumeId);
		const isThere = opened.volumeId === first.volumeId && !opened.page;
		return isOne && !isThere ? () => void goto(resolve(volumePath(first.volumeId))) : undefined;
	}

	/** To how the readings compare, where several pages of a volume have had a text before. */
	function comparisonOf(pages: readonly ImageDocument[]) {
		const volume = library.volumeOf(pages[0]);
		const isOne = pages.every(({ volumeId }) => volumeId === volume?.id);
		const isAny = pages.length > 1 && pages.some((page) => library.versionsOf(page).length > 0);
		if (!volume || !isOne || !isAny) return;
		return { label: t('accuracy'), onClick: () => volumeActions.ask('accuracy', volume) };
	}

	function tell(): void {
		const { done, stopped } = reading;
		if (engine.phase === 'failed') {
			// An open volume says so itself, with what can be done about it.
			if (opened.volume) return;
			const { trouble } = engine.failure ?? {};
			toast.error(t(trouble ? `trouble.${trouble}` : 'engine.failed'), {
				...notice,
				action: { label: t('show'), onClick: () => (engineDialog.open = true) },
			});
			return;
		}
		if (stopped) {
			const kept = opened.page && reading.setbackOf(opened.page)?.why === 'stopped';
			if (kept) toast(t('setback.stopped'), { ...notice, duration: undefined });
			return;
		}
		const [first] = done;
		if (!first) return;
		if (done.length === 1 && first === opened.page) {
			const former = reading.formerOf(first);
			if (former)
				toast(t('version.kept'), {
					...notice,
					action: { label: t('version.compare'), onClick: () => comparing.with(first, former) },
				});
			return;
		}
		const { kind, title, description } = endingOf(
			done.map((page) => ({
				number: numberOf(page),
				result: resultOf(page),
				setback: reading.setbackOf(page)?.why,
			})),
		);
		const go = wayTo(done);
		const show = go && { label: t('show'), onClick: go };
		const compare = comparisonOf(done);
		toast[kind](title, {
			...notice,
			description,
			action: show ?? compare,
			cancel: show && compare,
		});
	}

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
