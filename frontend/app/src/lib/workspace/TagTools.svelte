<script lang="ts">
	// Tags on a page. The first row is for the page while no words are chosen, what a model is to look for, and for the
	// words once there are any: what they name, in a list where each kind has a number to press. Which words they are is
	// seen in the line and on the page. The second is there from when a model is asked, and has what it suggests. Choosing
	// words changes the height of neither: the text below must not move while somebody draws over it.
	import { onMount, tick } from 'svelte';
	import { Button } from '@ui-kit/core/button';
	import { Kbd } from '@ui-kit/core/kbd';
	import { Progress } from '@ui-kit/core/progress';
	import { ArrowRight, TextSearch, X } from '@lucide/svelte';
	import { TAG_KINDS } from '@ra-atr/document';
	import type { PageTarget } from '@ra-atr/page-viewer';
	import { TAGGER_SIZE } from '@ra-atr/reading';
	import { amountOf, megabytes } from '#lib/amounts.ts';
	import { getLocale, t } from '#lib/i18n.svelte.ts';
	import { takesKeys } from '#lib/keys.ts';
	import type { Volume } from '#lib/library/library.svelte.ts';
	import { suggestions } from '#lib/tagger/suggestions.svelte.ts';
	import { numberOf } from '#lib/scans/pages.ts';
	import { opensDown } from '#lib/ui/opens.ts';
	import { tip } from '#lib/ui/tips/index.ts';
	import LookFor from './LookFor.svelte';
	import { canChangeLines } from './remove.ts';
	import { nextWith, openSuggested } from './suggested-pages.ts';
	import { inTagOrder, lookedFor, ownKinds, tagName } from './tags.svelte.ts';
	import TagAs from './TagAs.svelte';
	import TagMark from './TagMark.svelte';
	import type { TextView } from './text-view.svelte.ts';
	import WaitButton from '#lib/ui/WaitButton.svelte';

	let {
		id,
		volume,
		view,
		onfollow,
	}: {
		id: string;
		volume: Volume;
		view: TextView;
		/** Something was chosen that the page is to show. */
		onfollow: (to: PageTarget | null) => void;
	} = $props();

	const used = $derived(
		new Set(view.page.lines.flatMap(({ tags = [] }) => tags.map(({ kind }) => kind))),
	);
	const found = $derived(view.tags.suggested.map(({ tag }) => tag.kind));
	const kinds = $derived(inTagOrder([...TAG_KINDS, ...ownKinds.all, ...used, ...found]));
	const words = $derived(view.tags.markedText);

	/** The first row is for the words. */
	const isTagging = $derived(words !== '');
	/** The list of kinds is open. */
	let isChoosing = $state(false);

	const asked = $derived(suggestions.of(view.page));
	const left = $derived(view.tags.suggested.length);
	const inHand = $derived(view.tags.inHand);
	const yes = (kind: string): string =>
		t('tags.suggest.yes', { kind: tagName(kind).toLowerCase() });
	/** What is suggested on the volume's other pages, and the next of them. */
	const elsewhere = $derived.by(() => {
		const all = suggestions.left(volume.pages);
		all.delete(view.page);
		return all;
	});
	const next = $derived(nextWith(elsewhere, volume.pages, view.page));
	const totalElsewhere = $derived(
		[...elsewhere.values()].reduce((sum, { length }) => sum + length, 0),
	);
	const isLooking = $derived(asked === 'looking' || typeof asked === 'object');
	/** What came of it, where that is nothing to say yes or no to. */
	const answer = $derived.by(() => {
		if (asked === 'away' || asked === 'broken') return t(`tags.suggest.${asked}`);
		if (asked === 'done') return t('tags.suggest.none');
		return asked === 'nothing' ? t('tags.suggest.nothing') : null;
	});
	const percent = $derived(typeof asked === 'object' ? asked.percent : null);

	const how = $derived(
		suggestions.isHere === false
			? `${t('tags.suggest.how')} ${t('tags.suggest.fetch', { size: megabytes(TAGGER_SIZE, getLocale()) })}`
			: t('tags.suggest.how'),
	);

	onMount(() => void suggestions.check());

	let tools: HTMLElement;
	/** What there is to press on once something else has taken the place of what was pressed. */
	const NEXT = ['suggestion-yes', 'suggestions-begin', 'suggestions-next', 'suggest-tags'];

	/** Does it, and leads the keyboard on where it was on a button that is gone then. */
	async function leadingOn(act: () => void | Promise<void>): Promise<void> {
		const had = tools.contains(document.activeElement);
		await act();
		await tick();
		const at = document.activeElement;
		// The button that waited for the suggestions has kept the keyboard.
		const hasWaited = at instanceof HTMLElement && at.dataset.action === 'suggest-tags';
		if (!had || (at !== document.body && !hasWaited)) return;
		const next = NEXT.map((action) =>
			tools.querySelector<HTMLElement>(`[data-action="${action}"]:not(:disabled)`),
		);
		next.find((button) => button?.checkVisibility({ visibilityProperty: true }))?.focus();
	}

	function leaveWords(): void {
		getSelection()?.removeAllRanges();
		view.tags.leaveWords();
	}

	const decide = (kind: string | null): void =>
		void leadingOn(() => {
			onfollow(view.tags.decide(kind));
			if (left === 0) leaveWords();
		});

	function press(kind: string): void {
		if (inHand) decide(kind);
		else if (words) view.tags.tagAs(view.tags.isTagged(kind) ? null : kind);
	}

	/** Before the page hears it, which has a use of its own for `1`. */
	function onkeydowncapture(e: KeyboardEvent): void {
		if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || takesKeys(e.target)) return;
		if (inHand && e.key === '0') {
			e.preventDefault();
			if (!e.repeat) decide(null);
			return;
		}
		const kind = /^[1-9]$/.test(e.key) ? kinds[Number(e.key) - 1] : undefined;
		if (!kind || !words) return;
		e.preventDefault();
		isChoosing = false;
		if (!e.repeat) press(kind);
	}
</script>

<svelte:document {onkeydowncapture} />

<!-- A press here leaves the words chosen that were drawn over. -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions (nothing is done by the press itself) -->
<div
	bind:this={tools}
	{id}
	transition:opensDown
	class="flex flex-col gap-1.5 px-3 pb-2 text-xs"
	role="group"
	aria-label={t('tags')}
	onmousedown={(e) => {
		if (!(e.target instanceof HTMLInputElement)) e.preventDefault();
	}}
	data-tags
>
	<!-- Both stand here, and one is seen: so the row is as high as the higher of them. -->
	<div class="grid items-start">
		<div
			class={['col-start-1 row-start-1 flex min-w-0 items-center gap-1', !isTagging && 'invisible']}
		>
			<TagAs
				{kinds}
				isTagged={(kind) => view.tags.isTagged(kind)}
				onpress={press}
				onown={(kind) => words && view.tags.tagAs(kind)}
				bind:open={isChoosing}
			/>
			<Button
				variant="ghost"
				size="icon-sm"
				aria-label={t('tags.words.leave')}
				{...tip(t('tags.words.leave'))}
				onclick={() => leadingOn(leaveWords)}
				data-action="words-leave"><X /></Button
			>
		</div>
		<div
			class={[
				// What is chosen is cut short in the button, and the row stays one row.
				'col-start-1 row-start-1 flex min-w-0 items-center gap-2',
				isTagging && 'invisible',
			]}
		>
			<div class="flex min-w-0 *:min-w-0">
				<LookFor disabled={isLooking} onturn={() => suggestions.forgetAnswer(view.page)} />
			</div>
			<WaitButton
				variant="outline"
				size="sm"
				class="shrink-0"
				isWaiting={isLooking}
				waits={t('tags.suggest')}
				disabled={!isLooking && (!canChangeLines(view.page) || lookedFor.chosen.length === 0)}
				{...tip(how)}
				onclick={() => leadingOn(() => suggestions.ask(view.page, lookedFor.chosen))}
				data-action="suggest-tags"
				><TextSearch data-icon="inline-start" />{t('tags.suggest')}</WaitButton
			>
			<p
				class="text-muted-foreground min-w-20 flex-1 basis-0 leading-4"
				{...tip(t('tags.how.several'))}
			>
				{t('tags.how')}
			</p>
		</div>
	</div>
	{#if isLooking || left > 0 || answer}
		<div class="flex min-h-9 items-center gap-2" data-suggestions>
			{#if percent !== null}
				<p class="text-muted-foreground whitespace-nowrap">{t('tags.suggest.fetching')}</p>
				<Progress value={percent} class="flex-1" aria-label={t('tags.suggest.fetching')} />
				<span class="text-muted-foreground tabular-nums">{percent} %</span>
			{:else if isLooking}
				<p class="text-muted-foreground" role="status">{t('tags.suggest.looking')}</p>
			{:else}
				<div class="text-muted-foreground min-w-0 flex-1" aria-live="polite">
					{#if left > 0}
						<p class="text-foreground">
							{inHand ? t('tags.suggest.left', { n: left }) : amountOf('tags.suggest', left)}
						</p>
					{:else}
						<p class={asked === 'away' || asked === 'broken' ? 'text-foreground' : undefined}>
							{answer}
						</p>
					{/if}
				</div>
				{#if inHand}
					<Button size="sm" onclick={() => decide(inHand.tag.kind)} data-action="suggestion-yes"
						><TagMark kind={inHand.tag.kind} />{yes(inHand.tag.kind)}<Kbd
							class="bg-primary-foreground/20 text-primary-foreground -mr-0.5"
							aria-hidden="true">{kinds.indexOf(inHand.tag.kind) + 1}</Kbd
						></Button
					>
					<Button
						variant="secondary"
						size="sm"
						aria-keyshortcuts="0"
						onclick={() => decide(null)}
						data-action="suggestion-no"
						>{t('tags.suggest.no')}<Kbd class="-mr-0.5" aria-hidden="true">0</Kbd></Button
					>
				{:else if left > 0}
					<Button
						size="sm"
						onclick={() => leadingOn(() => onfollow(view.tags.toSuggestion(0)))}
						data-action="suggestions-begin">{t('tags.suggest.begin')}</Button
					>
				{/if}
				{#if left > 0}
					<Button
						variant="secondary"
						size="sm"
						onclick={() =>
							leadingOn(() => {
								view.tags.acceptAll();
								leaveWords();
							})}
						data-action="suggestions-all">{t('tags.suggest.all')}</Button
					>
				{/if}
			{/if}
		</div>
	{/if}
	{#if next && left === 0 && !isLooking}
		<div class="border-border flex items-center gap-2 border-t pt-2" data-suggested-elsewhere>
			<p class="min-w-0 flex-1">
				{t('tags.suggest.next.left', {
					suggestions: amountOf('tags.suggest', totalElsewhere),
					pages: amountOf('pages', elsewhere.size),
				})}
			</p>
			<Button
				size="sm"
				onclick={() => openSuggested(next, elsewhere.get(next) ?? [], true)}
				data-action="suggestions-next"
				>{t('tags.suggest.next', { n: numberOf(next) })}<ArrowRight
					data-icon="inline-end"
				/></Button
			>
		</div>
	{/if}
</div>
