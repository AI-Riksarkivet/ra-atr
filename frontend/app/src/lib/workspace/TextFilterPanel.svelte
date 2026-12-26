<script lang="ts">
	// What of the text is shown: lines by how sure the model was and how long they are, blocks by their kind, and lines
	// that ask for a look. It holds from page to page.
	import { RollingDigits } from '@ui-kit/core/rolling-digits';
	import { StatusMark } from '@ui-kit/core/status-mark';
	import { amountOf } from '#lib/amounts.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import { tip } from '#lib/ui/tips/index.ts';
	import KindChips from './KindChips.svelte';
	import { look } from './look.svelte.ts';
	import { stateOf, type LineState } from './text-filter.ts';
	import type { TextView } from './text-view.svelte.ts';
	import TextRanges from './TextRanges.svelte';

	let {
		id,
		view,
		underWay,
	}: { id: string; view: TextView; /** The page is being read. */ underWay: boolean } = $props();

	const TONES = { unsure: 'warning', corrected: 'accent', unread: 'destructive' } as const;

	function press(state: LineState): void {
		const { states } = look.only;
		const next = states.includes(state)
			? states.filter((each) => each !== state)
			: [...states, state];
		look.only = { ...look.only, states: next };
	}

	const states = $derived.by(() => {
		const { lines } = view.page;
		const inState = (state: LineState) => lines.filter((line) => stateOf(line) === state).length;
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
	<div role="group" aria-label={t('text.only.states')} class="-mx-2 flex flex-wrap gap-0.5">
		{#each states as { state, count, on } (state)}
			<button
				type="button"
				aria-pressed={on}
				{...tip(t(`text.only.${state}.what`))}
				disabled={count === 0 && !on}
				class="group/state text-muted-foreground hover:bg-control hover:text-foreground aria-pressed:bg-secondary aria-pressed:text-secondary-foreground focus-visible:ring-ring inline-flex h-7 items-center gap-1.5 rounded-sm px-2 text-xs whitespace-nowrap transition-colors duration-(--duration-fast) outline-none focus-visible:ring-2 disabled:pointer-events-none disabled:opacity-50"
				onclick={() => press(state)}
			>
				<StatusMark tone={TONES[state]} />
				{t(`text.only.${state}`)}
				<RollingDigits
					value={count}
					live={false}
					class="text-foreground group-aria-pressed/state:text-secondary-foreground"
				/>
			</button>
		{/each}
	</div>
</div>
