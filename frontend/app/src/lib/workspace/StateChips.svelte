<script lang="ts">
	// What a line can ask of a person: each a tile with how many there are of it. A press asks for those alone.
	import { RollingDigits } from '@ui-kit/core/rolling-digits';
	import { StatusMark } from '@ui-kit/core/status-mark';
	import { t } from '#lib/i18n.svelte.ts';
	import { tip } from '#lib/ui/tips/index.ts';
	import type { LineState } from './text-filter.ts';

	let {
		states,
		onpress,
	}: {
		states: readonly { state: LineState; count: number; on: boolean }[];
		onpress: (state: LineState) => void;
	} = $props();

	const TONES = { unsure: 'warning', corrected: 'accent', unread: 'destructive' } as const;
</script>

<div role="group" aria-label={t('text.only.states')} class="flex flex-wrap gap-1">
	{#each states as { state, count, on } (state)}
		<button
			type="button"
			aria-pressed={on}
			{...tip(t(`text.only.${state}.what`))}
			disabled={count === 0 && !on}
			class="group/state border-border text-foreground hover:bg-control aria-pressed:bg-secondary aria-pressed:text-secondary-foreground aria-pressed:border-primary/75 border focus-visible:ring-ring inline-flex h-7 items-center gap-1.5 rounded-sm px-2 text-xs whitespace-nowrap transition-colors duration-(--duration-fast) outline-none focus-visible:ring-2 disabled:pointer-events-none disabled:opacity-50"
			onclick={() => onpress(state)}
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
