<script lang="ts">
	// The kinds of tag that words have: each a tile in its colour with how many there are of it. A press asks for the lines
	// that have one, alone or with others.
	import { t } from '#lib/i18n.svelte.ts';
	import { tip } from '#lib/ui/tips/index.ts';
	import TagMark from './TagMark.svelte';
	import { inTagOrder, tagName } from './tags.svelte.ts';

	let {
		found,
		asked = $bindable(),
	}: {
		/** How many words or names have each kind. */
		found: ReadonlyMap<string, number>;
		/** Only these are asked for; none is named: tagged or not. */
		asked: readonly string[];
	} = $props();

	const kinds = $derived(inTagOrder([...found.keys(), ...asked]));

	const press = (kind: string): void => {
		asked = asked.includes(kind) ? asked.filter((each) => each !== kind) : [...asked, kind];
	};
</script>

<div role="group" aria-label={t('tags')} class="flex flex-wrap gap-0.5" data-tag-chips>
	{#each kinds as kind (kind)}
		<button
			type="button"
			aria-pressed={asked.includes(kind)}
			{...tip(t('tags.only.what', { kind: tagName(kind).toLowerCase() }))}
			class="text-muted-foreground hover:bg-control hover:text-foreground aria-pressed:bg-secondary aria-pressed:text-secondary-foreground aria-pressed:inset-ring-primary/75 aria-pressed:inset-ring-1 focus-visible:ring-ring inline-flex h-7 items-center gap-1.5 rounded-sm px-2 text-xs whitespace-nowrap transition-colors duration-(--duration-fast) outline-none focus-visible:ring-2"
			onclick={() => press(kind)}
		>
			<TagMark {kind} />{tagName(kind)}
			<span class="text-foreground tabular-nums">{found.get(kind) ?? 0}</span>
		</button>
	{/each}
</div>
