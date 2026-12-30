<script lang="ts">
	// Tags on a page, in two rows that stay as high as they are, since the text below must not move while somebody draws over
	// it. The first is for the page while no words are chosen, what a model is to look for, and for the words once there are
	// any: what they name, each kind with a number to press. The second says how it stands, and has what is suggested.
	import { onMount, tick, untrack } from 'svelte';
	import { Button } from '@ui-kit/core/button';
	import { Kbd } from '@ui-kit/core/kbd';
	import { Progress } from '@ui-kit/core/progress';
	import { ArrowRight, BookUser, Plus, TextSearch, X } from '@lucide/svelte';
	import { TAG_KINDS } from '@ra-atr/document';
	import type { PageTarget } from '@ra-atr/page-viewer';
	import { TAGGER_SIZE } from '@ra-atr/reading';
	import { amountOf, megabytes } from '#lib/amounts.ts';
	import { getLocale, t } from '#lib/i18n.svelte.ts';
	import { takesKeys } from '#lib/keys.ts';
	import type { Volume } from '#lib/library/library.svelte.ts';
	import { volumeActions } from '#lib/shell/volume-actions.svelte.ts';
	import { suggestions } from '#lib/tagger/suggestions.svelte.ts';
	import { numberOf } from '#lib/scans/pages.ts';
	import { tip } from '#lib/ui/tips/index.ts';
	import LookFor from './LookFor.svelte';
	import OwnKindForm from './OwnKindForm.svelte';
	import { canChangeLines } from './remove.ts';
	import { nextWith, openSuggested } from './suggested-pages.ts';
	import { inTagOrder, lookedFor, ownKinds, tagName } from './tags.svelte.ts';
	import TagMark from './TagMark.svelte';
	import type { TextView } from './text-view.svelte.ts';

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
	const found = $derived(view.suggested.map(({ tag }) => tag.kind));
	const kinds = $derived(inTagOrder([...TAG_KINDS, ...ownKinds.all, ...used, ...found]));
	const words = $derived(view.markedText);

	let isNaming = $state(false);
	/** The first row is for the words. */
	const isTagging = $derived(words !== '' || isNaming);
	let plus = $state<HTMLElement | null>(null);

	const asked = $derived(suggestions.of(view.page));
	const left = $derived(view.suggested.length);
	const inHand = $derived(view.inHand);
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
		if (!had || document.activeElement !== document.body) return;
		const next = NEXT.map((action) =>
			tools.querySelector<HTMLElement>(`[data-action="${action}"]:not(:disabled)`),
		);
		next.find((button) => button?.checkVisibility({ visibilityProperty: true }))?.focus();
	}

	function leaveWords(): void {
		getSelection()?.removeAllRanges();
		view.leaveWords();
	}

	const decide = (kind: string | null): void =>
		void leadingOn(() => {
			onfollow(view.decide(kind));
			if (left === 0) leaveWords();
		});

	function press(kind: string): void {
		if (inHand) decide(kind);
		else if (words) view.tagAs(view.isTagged(kind) ? null : kind);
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
		if (!e.repeat) press(kind);
	}

	async function stopNaming(): Promise<void> {
		isNaming = false;
		await tick();
		plus?.focus();
	}
</script>

<svelte:document {onkeydowncapture} />

<!-- A press here leaves the words chosen that were drawn over. -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions (nothing is done by the press itself) -->
<div
	bind:this={tools}
	{id}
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
			class={[
				// In one row whatever happens: with many kinds of a person's own the names are cut short.
				'col-start-1 row-start-1 flex min-w-0 items-center gap-1',
				!isTagging && 'invisible',
			]}
		>
			{#each isNaming ? [] : kinds as kind, i (kind)}
				<button
					type="button"
					aria-pressed={view.isTagged(kind)}
					aria-disabled={words === ''}
					aria-keyshortcuts={i < 9 ? String(i + 1) : undefined}
					class="border-border text-foreground hover:bg-control aria-pressed:bg-secondary aria-pressed:text-secondary-foreground aria-pressed:border-primary/75 focus-visible:ring-ring inline-flex h-7 min-w-9 items-center gap-1.5 rounded-sm border px-2 @max-lg/text:gap-1 @max-lg/text:px-1.5 whitespace-nowrap outline-none focus-visible:ring-2"
					{...tip(tagName(kind))}
					onclick={() => press(kind)}
					data-tag-kind={kind}
				>
					<TagMark {kind} /><span class="truncate">{tagName(kind)}</span>{#if i < 9}<Kbd
							class="-mr-0.5"
							aria-hidden="true">{i + 1}</Kbd
						>{/if}
				</button>
			{/each}
			{#if isNaming}
				<OwnKindForm
					onadd={(kind) => {
						if (words) view.tagAs(kind);
						void stopNaming();
					}}
					oncancel={stopNaming}
					field={(field) => untrack(() => field.focus())}
				/>
			{:else}
				<Button
					bind:ref={plus}
					variant="ghost"
					size="sm"
					class="shrink-0 @max-lg/text:w-7 @max-lg/text:px-0"
					aria-label={t('tags.kind.own')}
					{...tip(t('tags.kind.own'))}
					onclick={() => (isNaming = true)}
					data-action="tag-kind"
					><Plus data-icon="inline-start" /><span class="@max-lg/text:sr-only"
						>{t('tags.kind.new')}</span
					></Button
				>
			{/if}
		</div>
		<div
			class={[
				// As above: what is chosen is cut short in the button, and the row stays one row.
				'col-start-1 row-start-1 flex min-w-0 items-center gap-2',
				isTagging && 'invisible',
			]}
		>
			<div class="flex min-w-0 *:min-w-0">
				<LookFor disabled={isLooking} onturn={() => suggestions.forgetAnswer(view.page)} />
			</div>
			<Button
				variant="outline"
				size="sm"
				class="shrink-0"
				disabled={isLooking || !canChangeLines(view.page) || lookedFor.chosen.length === 0}
				{...tip(how)}
				onclick={() => leadingOn(() => suggestions.ask(view.page, lookedFor.chosen))}
				data-action="suggest-tags"
				><TextSearch data-icon="inline-start" />{t('tags.suggest')}</Button
			>
			<Button
				variant="ghost"
				size="sm"
				class="ml-auto shrink-0"
				{...tip(t('tags.index'))}
				onclick={() => volumeActions.ask('tags', volume)}
				data-action="tag-index"><BookUser data-icon="inline-start" />{t('tags.index.short')}</Button
			>
		</div>
	</div>
	<div class="flex min-h-9 items-center gap-2" data-suggestions>
		{#if percent !== null}
			<p class="text-muted-foreground whitespace-nowrap">{t('tags.suggest.fetching')}</p>
			<Progress value={percent} class="flex-1" aria-label={t('tags.suggest.fetching')} />
			<span class="text-muted-foreground tabular-nums">{percent} %</span>
		{:else if isLooking}
			<p class="text-muted-foreground" role="status">{t('tags.suggest.looking')}</p>
		{:else}
			<div class="text-muted-foreground min-w-0 flex-1" aria-live="polite" data-tag-words>
				{#if words}
					<p class="text-foreground truncate">
						{inHand || kinds.some((kind) => view.isTagged(kind))
							? t('prompt.quote', { words })
							: t('tags.words.what', { words })}
					</p>
					{#if left > 0}<p class="truncate">{t('tags.suggest.left', { n: left })}</p>{/if}
				{:else if left > 0}
					<p class="text-foreground">{amountOf('tags.suggest', left)}</p>
				{:else}
					<p class={asked === 'away' || asked === 'broken' ? 'text-foreground' : undefined}>
						{answer ?? t('tags.how')}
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
					variant="outline"
					size="sm"
					aria-keyshortcuts="0"
					onclick={() => decide(null)}
					data-action="suggestion-no"
					>{t('tags.suggest.no')}<Kbd class="-mr-0.5" aria-hidden="true">0</Kbd></Button
				>
			{:else if left > 0}
				<Button
					size="sm"
					onclick={() => leadingOn(() => onfollow(view.toSuggestion(0)))}
					data-action="suggestions-begin">{t('tags.suggest.begin')}</Button
				>
			{/if}
			{#if left > 0}
				<Button
					variant="outline"
					size="sm"
					onclick={() =>
						leadingOn(() => {
							view.acceptAll();
							leaveWords();
						})}
					data-action="suggestions-all">{t('tags.suggest.all')}</Button
				>
			{/if}
			{#if words}
				<Button
					variant="ghost"
					size="icon-sm"
					aria-label={t('tags.words.leave')}
					{...tip(t('tags.words.leave'))}
					onclick={() => leadingOn(leaveWords)}
					data-action="words-leave"><X /></Button
				>
			{/if}
		{/if}
	</div>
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
