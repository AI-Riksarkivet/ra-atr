<script lang="ts">
	// In what order the gallery has the pages: by their numbers, or by a figure of theirs, and which way.
	import { Button } from '@ui-kit/core/button';
	import * as DropdownMenu from '@ui-kit/core/dropdown-menu';
	import { ArrowDown, ArrowUp, ArrowUpDown, ChevronDown } from '@lucide/svelte';
	import { t } from '#lib/i18n.svelte.ts';
	import { CHOSEN } from '#lib/ui/chosen.ts';
	import { tip } from '#lib/ui/tips/index.ts';
	import { beginWith, type PageOrder } from './gallery-sort.ts';
	import type { Sort } from './sort.ts';

	let {
		orders,
		sort = $bindable(),
	}: {
		/** Those that would put these pages in order. */
		orders: readonly PageOrder[];
		sort: Sort<PageOrder>;
	} = $props();

	const Way = $derived(sort.down ? ArrowDown : ArrowUp);
	const isAsUsual = $derived(sort.by === 'number' && !sort.down);
	const ways = $derived([
		{ value: 'up', name: t(sort.by === 'number' ? 'sort.first' : 'sort.lowest') },
		{ value: 'down', name: t(sort.by === 'number' ? 'sort.last' : 'sort.highest') },
	]);
</script>

<DropdownMenu.Root>
	<DropdownMenu.Trigger>
		{#snippet child({ props })}
			<Button
				{...props}
				variant="secondary"
				size="sm"
				class={isAsUsual ? '' : CHOSEN}
				{...tip(t('sort.pages'))}
				data-action="sort"
			>
				{#if isAsUsual}
					<ArrowUpDown data-icon="inline-start" />{t('sort')}
				{:else}
					<Way data-icon="inline-start" /><span class="sr-only">{t('sort')}</span>
					{t(`sort.page.${sort.by}`)}
				{/if}
				<ChevronDown class="text-muted-foreground -mx-0.5" />
			</Button>
		{/snippet}
	</DropdownMenu.Trigger>
	<DropdownMenu.Content align="start" class="min-w-52" data-sort-menu>
		<DropdownMenu.RadioGroup
			aria-label={t('sort.pages')}
			bind:value={() => sort.by, (by) => (sort = beginWith(by as PageOrder))}
		>
			{#each orders as by (by)}
				<DropdownMenu.RadioItem value={by} closeOnSelect={false}
					>{t(`sort.page.${by}`)}</DropdownMenu.RadioItem
				>
			{/each}
		</DropdownMenu.RadioGroup>
		<DropdownMenu.Separator />
		<DropdownMenu.RadioGroup
			aria-label={t('sort.way')}
			bind:value={
				() => (sort.down ? 'down' : 'up'), (way) => (sort = { ...sort, down: way === 'down' })
			}
		>
			{#each ways as { value, name } (value)}
				<DropdownMenu.RadioItem {value} closeOnSelect={false}>{name}</DropdownMenu.RadioItem>
			{/each}
		</DropdownMenu.RadioGroup>
	</DropdownMenu.Content>
</DropdownMenu.Root>
