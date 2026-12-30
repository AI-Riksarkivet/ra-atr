<script lang="ts">
	// What of the text is shown: lines by how sure the model was and how long they are, blocks by their kind, and lines
	// that ask for a look. It holds from page to page.
	import { t } from '#lib/i18n.svelte.ts';
	import KindMenu from './KindMenu.svelte';
	import { opensDown } from '#lib/ui/opens.ts';
	import { look } from './look.svelte.ts';
	import { isIn, type LineState } from './text-filter.ts';
	import StateMenu from './StateMenu.svelte';
	import type { TextView } from './text-view.svelte.ts';
	import TextRanges from './TextRanges.svelte';

	let {
		id,
		view,
		underWay,
	}: { id: string; view: TextView; /** The page is being read. */ underWay: boolean } = $props();

	const hasKinds = $derived(view.kinds.size > 1 || look.only.kinds.length > 0);
	const states = $derived.by(() => {
		const { lines } = view.page;
		const inState = (state: LineState) => lines.filter((line) => isIn(line, state)).length;
		const counts = {
			unsure: inState('unsure'),
			corrected: inState('corrected'),
			checked: inState('checked'),
			unread: underWay ? 0 : inState('unread'),
		};
		return (['unsure', 'corrected', 'checked', 'unread'] as const)
			.map((state) => ({ state, count: counts[state] }))
			.filter(
				({ state, count }) => count > 0 || state !== 'unread' || look.only.states.includes(state),
			);
	});
</script>

<div {id} class="grid grid-cols-2 gap-x-5 gap-y-2 px-3 pb-2" data-text-filter transition:opensDown>
	<!-- One kind alone is no choice. -->
	{#if hasKinds}
		<KindMenu
			label={t('kinds')}
			found={view.kinds}
			bind:asked={() => look.only.kinds, (kinds) => (look.only = { ...look.only, kinds })}
			onpoint={(kind) => (view.pointedKind = kind)}
			wide
		/>
	{/if}
	<div class={['flex min-w-0', !hasKinds && 'col-span-2']}>
		<StateMenu
			{states}
			bind:asked={() => look.only.states, (states) => (look.only = { ...look.only, states })}
			wide
		/>
	</div>
	<TextRanges
		of="line"
		missing={view.missing}
		spread={view.spread}
		bind:ranges={
			() => look.only, ({ certainty, length }) => (look.only = { ...look.only, certainty, length })
		}
	/>
</div>
