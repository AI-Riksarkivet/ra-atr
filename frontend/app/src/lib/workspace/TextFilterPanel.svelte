<script lang="ts">
	// What of the text is shown: lines by how sure the model was and how long they are, blocks by their kind, and lines
	// that ask for a look. It holds from page to page.
	import { amountOf } from '#lib/amounts.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import KindChips from './KindChips.svelte';
	import { look } from './look.svelte.ts';
	import { isIn, type LineState } from './text-filter.ts';
	import StateChips from './StateChips.svelte';
	import type { TextView } from './text-view.svelte.ts';
	import TextRanges from './TextRanges.svelte';

	let {
		id,
		view,
		underWay,
	}: { id: string; view: TextView; /** The page is being read. */ underWay: boolean } = $props();

	function press(state: LineState): void {
		const { states } = look.only;
		const next = states.includes(state)
			? states.filter((each) => each !== state)
			: [...states, state];
		look.only = { ...look.only, states: next };
	}

	const states = $derived.by(() => {
		const { lines } = view.page;
		const inState = (state: LineState) => lines.filter((line) => isIn(line, state)).length;
		const counts = {
			unsure: inState('unsure'),
			corrected: inState('corrected'),
			unread: underWay ? 0 : inState('unread'),
		};
		return (['unsure', 'corrected', 'unread'] as const)
			.map((state) => ({ state, count: counts[state], on: look.only.states.includes(state) }))
			.filter(({ state, count, on }) => count > 0 || on || state !== 'unread');
	});
</script>

<div {id} class="flex flex-col gap-2 px-3 pb-2" data-text-filter>
	<div class="grid grid-cols-2 gap-5">
		<TextRanges
			of="line"
			missing={view.missing}
			spread={view.spread}
			bind:ranges={
				() => look.only,
				({ certainty, length }) => (look.only = { ...look.only, certainty, length })
			}
		/>
	</div>
	<!-- One kind alone is no choice. -->
	{#if view.kinds.size > 1 || look.only.kinds.length > 0}
		<div class="-mx-1.5">
			<KindChips
				found={view.kinds}
				bind:asked={() => look.only.kinds, (kinds) => (look.only = { ...look.only, kinds })}
				label={t('text.only.kinds')}
				count={(n) => amountOf('regions', n)}
				onpoint={(kind) => (view.pointedKind = kind)}
			/>
		</div>
	{/if}
	<StateChips {states} onpress={press} />
</div>
