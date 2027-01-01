<script lang="ts">
	// Of a volume that is a folder of this computer: have the scans read that come into it from now on. The button says
	// while that goes on, and how many have come.
	import { Alert, AlertDescription } from '@ui-kit/core/alert';
	import { Button } from '@ui-kit/core/button';
	import * as Popover from '@ui-kit/core/popover';
	import { Select } from '@ui-kit/core/select';
	import { ChevronDown, FolderSync } from '@lucide/svelte';
	import { amountOf } from '#lib/amounts.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import type { Volume } from '#lib/library/library.svelte.ts';
	import { CHOSEN } from '#lib/ui/chosen.ts';
	import StopIcon from '#lib/ui/StopIcon.svelte';
	import { tip } from '#lib/ui/tips/index.ts';
	import { BESIDE, newScans, type Beside } from './new-scans.svelte.ts';

	let { volume }: { volume: Volume } = $props();

	const id = $props.id();
	const watch = $derived(newScans.of(volume));
	const WAYS = [...BESIDE, 'none'] as const;
	let way = $state<Beside | 'none'>('txt');
	let isOpen = $state(false);

	/** What was pressed. It is done once this has closed, which else would show for a moment what comes next. */
	let pressed: (() => void) | undefined;
	function closeAnd(act: () => void): void {
		pressed = act;
		isOpen = false;
	}
	function closed(): void {
		pressed?.();
		pressed = undefined;
	}
</script>

<Popover.Root bind:open={isOpen} onOpenChangeComplete={(open) => !open && closed()}>
	<Popover.Trigger>
		{#snippet child({ props })}
			<Button
				{...props}
				variant="secondary"
				size="sm"
				class={watch ? CHOSEN : ''}
				{...tip(t('newScans.about'))}
				data-action="new-scans"
				data-new-scans={watch ? (watch.isAway ? 'away' : 'on') : 'off'}
			>
				<FolderSync data-icon="inline-start" />
				<span class="tabular-nums"
					>{!watch
						? t('newScans')
						: watch.isAway
							? t('newScans.away.short')
							: watch.came > 0
								? amountOf('newScans.came', watch.came)
								: t('newScans.waits')}</span
				>
				<ChevronDown class="text-muted-foreground -mx-0.5" />
			</Button>
		{/snippet}
	</Popover.Trigger>
	<Popover.Content align="start" class="flex w-88 flex-col gap-3 p-4" aria-labelledby="{id}-title">
		<h2 id="{id}-title" class="text-sm font-medium">{t('newScans.title')}</h2>
		{#if watch}
			{#if watch.isAway}
				<Alert variant="warning" size="sm"
					><AlertDescription>{t('newScans.away')}</AlertDescription></Alert
				>
			{/if}
			<p class="text-muted-foreground text-xs text-pretty">
				{t(watch.beside ? `newScans.on.${watch.beside}` : 'newScans.on.none')}
			</p>
			<Button
				variant="secondary"
				size="sm"
				class="self-start"
				onclick={() => closeAnd(() => newScans.stop(volume))}
				data-action="stop-new-scans"
				><StopIcon data-icon="inline-start" />{t('newScans.stop')}</Button
			>
		{:else}
			<p class="text-muted-foreground text-xs text-pretty">{t('newScans.how')}</p>
			<div class="flex flex-col gap-1.5">
				<label for="{id}-beside" class="text-xs font-medium">{t('newScans.beside')}</label>
				<Select
					id="{id}-beside"
					value={way}
					options={WAYS.map((value) => ({ value, label: t(`newScans.beside.${value}`) }))}
					onValueChange={(value) => (way = value as typeof way)}
				/>
			</div>
			<Button
				size="sm"
				class="self-start"
				onclick={() => closeAnd(() => void newScans.start(volume, way === 'none' ? null : way))}
				data-action="start-new-scans">{t('newScans.start')}</Button
			>
		{/if}
	</Popover.Content>
</Popover.Root>
