<script lang="ts">
	// What is searched: one volume or all of them, regions of some kinds, lines that ask for a look or name somebody.
	import { Select } from '@ui-kit/core/select';
	import { amountOf } from '#lib/amounts.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import { library, titleOf } from '#lib/library/library.svelte.ts';
	import { opened } from '#lib/opened.ts';
	import KindChips from '#lib/workspace/KindChips.svelte';
	import TagChips from '#lib/workspace/TagChips.svelte';
	import StateChips from '#lib/workspace/StateChips.svelte';
	import type { LineState } from '#lib/workspace/text-filter.ts';
	import { find } from './find.svelte.ts';
	import type { Sought } from './searched.ts';

	let { id }: { id: string } = $props();

	const ALL = 'all';
	const volumes = $derived(opened.latestFirst(library.volumes));
	const states = $derived(
		(['unsure', 'corrected'] as const).map((state) => ({
			state,
			count: find.tally?.states[state] ?? 0,
			on: find.only.states.includes(state),
		})),
	);

	function press(state: LineState): void {
		const had = find.only.states;
		const next = had.filter((each) => each !== state);
		find.only = {
			...find.only,
			states: next.length < had.length ? next : [...had, state as Sought],
		};
	}
</script>

<div
	{id}
	class="border-border flex shrink-0 flex-wrap items-center gap-x-6 gap-y-2 border-b px-3 py-2"
	data-find-filter
>
	<div class="max-w-64 shrink-0">
		<Select
			ariaLabel={t('search.all.within')}
			value={find.within ?? ALL}
			options={[
				{ value: ALL, label: t('search.all.everywhere') },
				...volumes.map((volume) => ({ value: volume.id, label: titleOf(volume) })),
			]}
			onValueChange={(to: string) => (find.within = to === ALL ? null : to)}
		/>
	</div>
	<StateChips {states} onpress={press} />
	{#if find.tally && (find.tally.tags.size > 0 || find.only.tags.length > 0)}
		<TagChips
			found={find.tally.tags}
			bind:asked={() => find.only.tags, (tags) => (find.only = { ...find.only, tags })}
		/>
	{:else if find.tally}
		<p class="text-muted-foreground text-xs">{t('tags.only.none')}</p>
	{/if}
	<!-- One kind alone is no choice. -->
	{#if find.tally && (find.tally.kinds.size > 1 || find.only.kinds.length > 0)}
		<div class="max-w-full min-w-0 grow basis-96">
			<KindChips
				found={find.tally.kinds}
				bind:asked={() => find.only.kinds, (kinds) => (find.only = { ...find.only, kinds })}
				label={t('search.all.kinds')}
				count={(n) => amountOf('regions', n)}
			/>
		</div>
	{/if}
</div>
