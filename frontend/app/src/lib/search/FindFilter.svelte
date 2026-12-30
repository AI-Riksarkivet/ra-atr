<script lang="ts">
	// What is searched: one volume or all of them, regions of some kinds, lines that ask for a look or name somebody.
	import { Button } from '@ui-kit/core/button';
	import { Select } from '@ui-kit/core/select';
	import { X } from '@lucide/svelte';
	import { t } from '#lib/i18n.svelte.ts';
	import { library, titleOf } from '#lib/library/library.svelte.ts';
	import { opened } from '#lib/opened.ts';
	import { tip } from '#lib/ui/tips/index.ts';
	import KindMenu from '#lib/workspace/KindMenu.svelte';
	import StateMenu from '#lib/workspace/StateMenu.svelte';
	import TagMenu from '#lib/workspace/TagMenu.svelte';
	import { find } from './find.svelte.ts';

	let {
		one = false,
	}: {
		/** One volume at a time is chosen, and not all of them. */
		one?: boolean;
	} = $props();

	const ALL = 'all';
	/** What a person looks for apart from the rest, by `classKey`. */
	const USUAL = ['text', 'marginalia', 'table'];
	const volumes = $derived(opened.latestFirst(library.volumes));
	const states = $derived(
		(['unsure', 'corrected'] as const).map((state) => ({
			state,
			count: find.tally?.states[state] ?? 0,
		})),
	);
	const asked = $derived(find.asked - (one ? 1 : 0));

	function clear(): void {
		const kept = one ? find.within : null;
		find.clearFilter();
		find.within = kept;
	}
</script>

<div class="flex min-w-0 items-center gap-1.5" data-find-filter>
	<div class="max-w-56 min-w-0">
		<Select
			size="sm"
			ariaLabel={t('search.all.within')}
			value={find.within ?? ALL}
			options={[
				...(one ? [] : [{ value: ALL, label: t('search.all.everywhere') }]),
				...volumes.map((volume) => ({ value: volume.id, label: titleOf(volume) })),
			]}
			onValueChange={(to: string) => (find.within = to === ALL ? null : to)}
		/>
	</div>
	<KindMenu
		label={t('search.all.only')}
		found={find.tally?.kinds ?? new Map()}
		always={USUAL}
		bind:asked={() => find.only.kinds, (kinds) => (find.only = { ...find.only, kinds })}
	/>
	<StateMenu
		{states}
		bind:asked={() => find.only.states, (states) => (find.only = { ...find.only, states })}
	/>
	<TagMenu
		found={find.tally?.tags ?? new Map()}
		bind:asked={() => find.only.tags, (tags) => (find.only = { ...find.only, tags })}
	/>
	{#if asked > 0}
		<Button
			variant="ghost"
			size="icon-sm"
			class="shrink-0"
			aria-label={t('filter.clear')}
			{...tip(t('filter.clear'))}
			data-action="filter-clear"
			onclick={clear}><X /></Button
		>
	{/if}
</div>
