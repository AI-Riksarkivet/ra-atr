<script lang="ts">
	// Which tags are asked for: each with its colour and how many there are of it.
	import { t } from '#lib/i18n.svelte.ts';
	import ManyMenu from '#lib/ui/many-menu/ManyMenu.svelte';
	import TagMark from './TagMark.svelte';
	import { inTagOrder, tagName } from './tags.svelte.ts';

	let {
		found,
		asked = $bindable(),
		wide = false,
	}: {
		/** How many there are of each kind. */
		found: ReadonlyMap<string, number>;
		/** Only these are asked for; none is named: tagged or not. */
		asked: readonly string[];
		/** As wide as the place that it stands in. */
		wide?: boolean;
	} = $props();

	const choices = $derived(
		inTagOrder([...found.keys(), ...asked]).map((kind) => ({
			value: kind,
			name: tagName(kind),
			count: found.get(kind) ?? 0,
		})),
	);
</script>

<ManyMenu
	{wide}
	label={t('tags')}
	{choices}
	bind:chosen={asked}
	all={t('tags.all')}
	data-many="tags"
>
	{#snippet mark(kind)}<TagMark {kind} />{/snippet}
	{#snippet foot()}
		{#if choices.length === 0}
			<p class="text-muted-foreground max-w-60 px-2 pb-1.5 text-xs">{t('tags.only.none')}</p>
		{/if}
	{/snippet}
</ManyMenu>
