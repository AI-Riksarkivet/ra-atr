<script lang="ts">
	// The heads of the list's columns, over it. A press on the confidence sorts the lines within each region by it, as the
	// design system's own head does in a table (`sort-header`); one on the lines has them as they are read again.
	import { ChevronDown, ChevronsUpDown, ChevronUp } from '@lucide/svelte';
	import { t } from '#lib/i18n.svelte.ts';
	import { tip } from '#lib/ui/tips/index.ts';
	import type { TextView } from './text-view.svelte.ts';

	let { view }: { view: TextView } = $props();

	const Way = $derived(
		view.sort === null ? ChevronsUpDown : view.sort === 'up' ? ChevronUp : ChevronDown,
	);
	const HEAD =
		'hover:text-foreground focus-visible:ring-ring aria-pressed:text-foreground inline-flex h-6 shrink-0 items-center gap-1 rounded-sm px-1 transition-colors duration-(--duration-fast) outline-none focus-visible:ring-2';
</script>

<div
	class="text-muted-foreground border-border flex h-7 shrink-0 items-center justify-between border-t pr-2 pl-1 text-xs"
	role="group"
	aria-label={t('sort.lines')}
	data-line-head
>
	<button
		type="button"
		class={HEAD}
		aria-pressed={view.sort === null}
		{...tip(t('sort.line.about'))}
		data-sort="line"
		onclick={() => (view.sort = null)}>{t('sort.line')}</button
	>
	<button
		type="button"
		class={HEAD}
		aria-pressed={view.sort !== null}
		{...tip(t(view.sort === 'up' ? 'sort.certainty.down' : 'sort.certainty.up'))}
		data-sort="certainty"
		onclick={() => (view.sort = view.sort === 'up' ? 'down' : 'up')}
		>{t('sort.page.certainty')}<Way
			class={['size-3', view.sort === null && 'opacity-50']}
		/></button
	>
</div>
