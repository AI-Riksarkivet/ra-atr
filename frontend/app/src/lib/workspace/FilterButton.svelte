<script lang="ts">
	// Opens a filter, says how much it asks for, and takes all of that back.
	import { Button } from '@ui-kit/core/button';
	import { ChevronDown, ListFilter, X } from '@lucide/svelte';
	import { t } from '#lib/i18n.svelte.ts';

	let {
		open = $bindable(),
		controls,
		asked,
		disabled = false,
		onclear,
	}: {
		open: boolean;
		/** The id of what it opens. */
		controls: string;
		/** So many things are asked for. */
		asked: number;
		disabled?: boolean;
		onclear: () => void;
	} = $props();
</script>

<div class="flex shrink-0 items-center">
	<Button
		variant={open || asked > 0 ? 'secondary' : 'ghost'}
		size="sm"
		aria-expanded={open}
		aria-controls={open ? controls : undefined}
		{disabled}
		data-action="filter"
		onclick={() => (open = !open)}
	>
		<ListFilter data-icon="inline-start" />{t('filter')}
		{#if asked > 0}
			<span
				class="bg-primary text-primary-foreground min-w-4 rounded-full px-1 text-center text-[0.7rem] leading-4 tabular-nums"
				>{asked}</span
			>
		{/if}
		<ChevronDown
			class={[
				'text-muted-foreground -mx-0.5 transition-transform duration-(--duration-fast)',
				open && 'rotate-180',
			]}
		/>
	</Button>
	{#if asked > 0}
		<Button
			variant="ghost"
			size="icon-sm"
			aria-label={t('filter.clear')}
			data-action="filter-clear"
			onclick={onclear}><X /></Button
		>
	{/if}
</div>
