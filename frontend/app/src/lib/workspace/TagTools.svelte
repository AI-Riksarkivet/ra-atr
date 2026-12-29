<script lang="ts">
	// What the chosen words name: somebody, a place, a day, or what the person has a kind of their own for. The kinds stand
	// in one place while they go from word to word, and each has a number to press.
	import { onMount, tick, untrack } from 'svelte';
	import { Button } from '@ui-kit/core/button';
	import { Input } from '@ui-kit/core/input';
	import { Kbd } from '@ui-kit/core/kbd';
	import { Progress } from '@ui-kit/core/progress';
	import { BookUser, Plus, TextSearch, X } from '@lucide/svelte';
	import { TAG_KINDS } from '@ra-atr/document';
	import type { PageTarget } from '@ra-atr/page-viewer';
	import { TAGGER_SIZE } from '@ra-atr/reading';
	import { amountOf, megabytes } from '#lib/amounts.ts';
	import { getLocale, t } from '#lib/i18n.svelte.ts';
	import { takesKeys } from '#lib/keys.ts';
	import type { Volume } from '#lib/library/library.svelte.ts';
	import { volumeActions } from '#lib/shell/volume-actions.svelte.ts';
	import { suggestions } from '#lib/tagger/suggestions.svelte.ts';
	import { canChangeLines } from './remove.ts';
	import { inTagOrder, kindCalled, ownKinds, tagName } from './tags.svelte.ts';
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
	const kinds = $derived(inTagOrder([...TAG_KINDS, ...ownKinds.all, ...used]));
	const words = $derived(view.markedText);

	let isNaming = $state(false);
	let name = $state('');
	let plus = $state<HTMLElement | null>(null);

	const asked = $derived(suggestions.of(view.page));
	const left = $derived(view.suggested.length);
	const inHand = $derived(view.inHand);
	const yes = (kind: string): string =>
		t('tags.suggest.yes', { kind: tagName(kind).toLowerCase() });
	const percent = $derived(typeof asked === 'object' ? asked.percent : null);

	onMount(() => void suggestions.check());

	const decide = (kind: string | null): void => onfollow(view.decide(kind));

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
		[isNaming, name] = [false, ''];
		await tick();
		plus?.focus();
	}

	function add(e: SubmitEvent): void {
		e.preventDefault();
		const kind = ownKinds.add(name);
		if (!kind) return;
		if (words) view.tagAs(kind);
		void stopNaming();
	}
</script>

{#snippet all()}
	<Button variant="outline" size="sm" onclick={() => view.acceptAll()} data-action="suggestions-all"
		>{t('tags.suggest.all')}</Button
	>
{/snippet}

<svelte:document {onkeydowncapture} />

<!-- A press here leaves the words chosen that were drawn over. -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions (nothing is done by the press itself) -->
<div
	{id}
	class="flex flex-col gap-1.5 px-3 pb-2 text-xs"
	role="group"
	aria-label={t('tags')}
	onmousedown={(e) => {
		if (!(e.target instanceof HTMLInputElement)) e.preventDefault();
	}}
	data-tags
>
	<div class="flex flex-wrap items-center gap-1">
		{#each kinds as kind, i (kind)}
			<span class="inline-flex items-center">
				<button
					type="button"
					aria-pressed={words !== '' && view.isTagged(kind)}
					aria-disabled={words === ''}
					aria-keyshortcuts={i < 9 ? String(i + 1) : undefined}
					class="border-border text-foreground hover:bg-control aria-pressed:bg-secondary aria-pressed:text-secondary-foreground aria-pressed:border-primary/75 focus-visible:ring-ring inline-flex h-7 items-center gap-1.5 rounded-sm border px-2 whitespace-nowrap outline-none focus-visible:ring-2 aria-disabled:cursor-default aria-disabled:opacity-60 aria-disabled:hover:bg-transparent"
					onclick={() => press(kind)}
					data-tag-kind={kind}
				>
					<TagMark {kind} />{tagName(kind)}{#if i < 9}<Kbd class="-mr-0.5" aria-hidden="true"
						>{i + 1}</Kbd
					>{/if}
				</button>
				{#if ownKinds.all.includes(kind) && !used.has(kind)}
					<Button
						variant="ghost"
						size="icon-xs"
						aria-label={t('tags.kind.remove', { name: tagName(kind) })}
						onclick={() => ownKinds.remove(kind)}><X /></Button
					>
				{/if}
			</span>
		{/each}
		{#if isNaming}
			<form class="flex items-center gap-1" onsubmit={add}>
				<Input
					bind:value={name}
					maxlength={40}
					class="h-7 w-32 px-2 text-xs"
					aria-label={t('tags.kind.name')}
					placeholder={t('tags.kind.like')}
					onkeydown={(e: KeyboardEvent) => {
						if (e.key !== 'Escape') return;
						e.preventDefault();
						e.stopPropagation();
						void stopNaming();
					}}
					{@attach (field) => untrack(() => field.focus())}
				/>
				<Button type="submit" size="xs" disabled={kindCalled(name) === null}
					>{t('tags.kind.add')}</Button
				>
				<Button size="xs" variant="ghost" onclick={stopNaming}>{t('cancel')}</Button>
			</form>
		{:else}
			<Button
				bind:ref={plus}
				variant="ghost"
				size="sm"
				onclick={() => (isNaming = true)}
				data-action="tag-kind"><Plus data-icon="inline-start" />{t('tags.kind.new')}</Button
			>
		{/if}
	</div>
	<div class="flex min-h-7 items-center gap-2">
		<p class="text-muted-foreground min-w-0 flex-1" aria-live="polite" data-tag-words>
			{#if words}<span class="text-foreground line-clamp-1 break-all">“{words}”</span>{:else}{t('tags.how')}{/if}
		</p>
		<Button
			variant="ghost"
			size="sm"
			class="shrink-0"
			onclick={() => volumeActions.ask('tags', volume)}
			data-action="tag-index"><BookUser data-icon="inline-start" />{t('tags.index')}</Button
		>
	</div>
	<div
		class="border-border flex min-h-9 flex-wrap items-center gap-2 border-t pt-2"
		data-suggestions
	>
		{#if percent !== null}
			<p class="text-muted-foreground whitespace-nowrap">{t('tags.suggest.fetching')}</p>
			<Progress value={percent} class="flex-1" aria-label={t('tags.suggest.fetching')} />
			<span class="text-muted-foreground tabular-nums">{percent} %</span>
		{:else if asked === 'looking'}
			<p class="text-muted-foreground" role="status">{t('tags.suggest.looking')}</p>
		{:else if inHand}
			<p class="text-muted-foreground min-w-0 flex-1" aria-live="polite">
				{t('tags.suggest.at', { n: view.suggested.indexOf(inHand) + 1, total: left })}
			</p>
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
			{@render all()}
		{:else if left > 0}
			<p class="min-w-0 flex-1" role="status">{amountOf('tags.suggest', left)}</p>
			<Button
				size="sm"
				onclick={() => onfollow(view.toSuggestion(0))}
				data-action="suggestions-begin">{t('tags.suggest.begin')}</Button
			>
			{@render all()}
		{:else if asked === 'done'}
			<p class="text-muted-foreground" role="status">{t('tags.suggest.none')}</p>
		{:else}
			<Button
				variant="outline"
				size="sm"
				class="shrink-0"
				disabled={!canChangeLines(view.page)}
				onclick={() => void suggestions.ask(view.page)}
				data-action="suggest-tags"
				><TextSearch data-icon="inline-start" />{t('tags.suggest')}</Button
			>
			<p
				class="text-muted-foreground min-w-0 flex-1"
				role={asked === 'failed' ? 'alert' : undefined}
			>
				{#if asked === 'failed'}{t('tags.suggest.failed')}{:else}{t('tags.suggest.how')}
					{#if suggestions.isHere === false}{t('tags.suggest.fetch', {
							size: megabytes(TAGGER_SIZE, getLocale()),
						})}{/if}{/if}
			</p>
		{/if}
	</div>
</div>
