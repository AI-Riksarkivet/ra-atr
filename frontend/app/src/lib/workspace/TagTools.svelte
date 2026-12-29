<script lang="ts">
	// What the chosen words name: somebody, a place, a day, or what the person has a kind of their own for. The kinds stand
	// in one place while they go from word to word, and each has a number to press.
	import { tick, untrack } from 'svelte';
	import { Button } from '@ui-kit/core/button';
	import { Input } from '@ui-kit/core/input';
	import { Kbd } from '@ui-kit/core/kbd';
	import { BookUser, Plus, X } from '@lucide/svelte';
	import { TAG_KINDS } from '@ra-atr/document';
	import { t } from '#lib/i18n.svelte.ts';
	import { takesKeys } from '#lib/keys.ts';
	import type { Volume } from '#lib/library/library.svelte.ts';
	import { volumeActions } from '#lib/shell/volume-actions.svelte.ts';
	import { inTagOrder, kindCalled, ownKinds, tagName } from './tags.svelte.ts';
	import TagMark from './TagMark.svelte';
	import type { TextView } from './text-view.svelte.ts';

	let { id, volume, view }: { id: string; volume: Volume; view: TextView } = $props();

	const used = $derived(
		new Set(view.page.lines.flatMap(({ tags = [] }) => tags.map(({ kind }) => kind))),
	);
	const kinds = $derived(inTagOrder([...TAG_KINDS, ...ownKinds.all, ...used]));
	const words = $derived(view.markedText);

	let isNaming = $state(false);
	let name = $state('');
	let plus = $state<HTMLElement | null>(null);

	function press(kind: string): void {
		if (words) view.tagAs(view.isTagged(kind) ? null : kind);
	}

	/** Before the page hears it, which has a use of its own for `1`. */
	function onkeydowncapture(e: KeyboardEvent): void {
		if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || takesKeys(e.target)) return;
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
</div>
