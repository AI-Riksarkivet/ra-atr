<script lang="ts" generics="State extends LineState">
	// Which lines are asked for: those that the model was unsure of, those that a person has corrected, and so on.
	import { StatusMark } from '@ui-kit/core/status-mark';
	import { t } from '#lib/i18n.svelte.ts';
	import ManyMenu from '#lib/ui/many-menu/ManyMenu.svelte';
	import type { LineState } from './text-filter.ts';

	let {
		states,
		asked = $bindable(),
		wide = false,
	}: {
		/** How many lines there are of each. */
		states: readonly { state: State; count: number }[];
		/** Only these are asked for; none is named: every line. */
		asked: readonly State[];
		/** As wide as the place that it stands in. */
		wide?: boolean;
	} = $props();

	const TONES = {
		unsure: 'warning',
		corrected: 'accent',
		checked: 'success',
		unread: 'destructive',
	} as const;
	const choices = $derived(
		states.map(({ state, count }) => ({ value: state, name: t(`text.only.${state}`), count })),
	);
</script>

<ManyMenu
	{wide}
	label={t('text.status')}
	{choices}
	bind:chosen={asked}
	all={t('many.every')}
	data-many="states"
>
	{#snippet mark(state)}<StatusMark tone={TONES[state]} />{/snippet}
</ManyMenu>
