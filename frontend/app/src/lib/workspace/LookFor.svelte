<script lang="ts">
	// The kinds of name that the model is to look for, and a kind of the person's own.
	import { Button } from '@ui-kit/core/button';
	import { X } from '@lucide/svelte';
	import { LEARNED_KINDS } from '@ra-atr/reading';
	import { t } from '#lib/i18n.svelte.ts';
	import ManyMenu from '#lib/ui/many-menu/ManyMenu.svelte';
	import OwnKindForm from './OwnKindForm.svelte';
	import TagMark from './TagMark.svelte';
	import { lookedFor, ownKinds, tagName } from './tags.svelte.ts';

	let { disabled = false, onturn }: { disabled?: boolean; onturn?: () => void } = $props();

	const choices = $derived(lookedFor.choices.map((kind) => ({ value: kind, name: tagName(kind) })));
	const isOwn = (kind: string): boolean => !LEARNED_KINDS.includes(kind);

	function turn(kinds: readonly string[]): void {
		for (const kind of lookedFor.choices)
			if (lookedFor.has(kind) !== kinds.includes(kind)) lookedFor.turn(kind, kinds.includes(kind));
		onturn?.();
	}
</script>

<ManyMenu
	label={t('tags.suggest.for')}
	{choices}
	bind:chosen={() => lookedFor.chosen, turn}
	{disabled}
	data-many="look-for"
>
	{#snippet mark(kind)}<TagMark {kind} />{/snippet}
	{#snippet beside(kind)}
		{#if isOwn(kind)}
			<Button
				variant="ghost"
				size="icon-xs"
				class="mr-1"
				aria-label={t('tags.kind.remove', { name: tagName(kind) })}
				onclick={() => ownKinds.remove(kind)}><X /></Button
			>
		{/if}
	{/snippet}
	{#snippet foot()}
		<div class="border-border mt-1 flex max-w-64 flex-col gap-1.5 border-t p-2 text-xs">
			<span class="font-medium">{t('tags.kind.own')}</span>
			<OwnKindForm onadd={(kind) => turn([...lookedFor.chosen, kind])} />
			{#if lookedFor.chosen.some(isOwn)}
				<p class="text-muted-foreground">{t('tags.suggest.own')}</p>
			{/if}
		</div>
	{/snippet}
</ManyMenu>
