<script lang="ts">
	// How the gallery shows its scans: in how many columns, which is how large they are, and with or without the regions.
	import { Button } from '@ui-kit/core/button';
	import * as Popover from '@ui-kit/core/popover';
	import { Switch } from '@ui-kit/core/switch';
	import * as ToggleGroup from '@ui-kit/core/toggle-group';
	import { ChevronDown, LayoutGrid } from '@lucide/svelte';
	import { amountOf } from '#lib/amounts.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import { tip } from '#lib/ui/tips/index.ts';
	import { look } from './look.svelte.ts';

	let {
		now,
		choices,
		onchoose,
	}: {
		/** So many columns there are. */
		now: number;
		/** Those that fit. */
		choices: readonly number[];
		/** null: as many as fit by themselves. */
		onchoose: (columns: number | null) => void;
	} = $props();

	const FIT = 'fit';
</script>

<Popover.Root>
	<Popover.Trigger>
		{#snippet child({ props })}
			<Button
				{...props}
				variant="ghost"
				size="sm"
				{...tip(t('gallery.look'))}
				data-action="columns"
			>
				<LayoutGrid data-icon="inline-start" /><span class="tabular-nums"
					><span class="max-lg:sr-only">{amountOf('table.columns', now)}</span><span
						class="lg:hidden"
						aria-hidden="true">{now}</span
					></span
				>
				<ChevronDown class="text-muted-foreground -mx-0.5" />
			</Button>
		{/snippet}
	</Popover.Trigger>
	<Popover.Content
		align="end"
		class="flex w-auto max-w-[calc(100vw-1rem)] flex-col gap-3 p-3 text-sm"
		aria-label={t('gallery.look')}
		data-gallery-look
	>
		<div class="flex flex-col gap-1.5">
			<span>{t('gallery.columns')}</span>
			<ToggleGroup.Root
				size="sm"
				label={t('gallery.columns')}
				bind:value={
					() => (look.columns === null ? FIT : String(now)),
					(to) => onchoose(to === FIT ? null : Number(to))
				}
			>
				<ToggleGroup.Item value={FIT}>{t('gallery.columns.fit')}</ToggleGroup.Item>
				{#each choices as n (n)}
					<ToggleGroup.Item value={String(n)} class="min-w-7 px-1.5 tabular-nums"
						>{n}</ToggleGroup.Item
					>
				{/each}
			</ToggleGroup.Root>
		</div>
		<label class="flex items-center justify-between gap-3"
			>{t('gallery.sketch')} <Switch bind:checked={look.sketch} /></label
		>
	</Popover.Content>
</Popover.Root>
