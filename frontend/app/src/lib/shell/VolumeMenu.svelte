<script lang="ts">
	// Beside the open volume's name: the other volumes to go to, and what can be done with this one.
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { Button } from '@ui-kit/core/button';
	import * as DropdownMenu from '@ui-kit/core/dropdown-menu';
	import { ChevronsUpDown } from '@lucide/svelte';
	import { volumePath } from '#lib/addresses.ts';
	import { amountOf } from '#lib/amounts.ts';
	import { reading } from '#lib/engine/reading.svelte.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import { library, titleOf, type Volume } from '#lib/library/library.svelte.ts';
	import VolumeIcon from './VolumeIcon.svelte';
	import VolumeItems from './VolumeItems.svelte';

	let { volume }: { volume: Volume } = $props();

	/** All of them are on the start page. */
	const NEAR = 8;
	const others = $derived(
		library.volumes
			.filter(({ id }) => id !== volume.id)
			.toReversed()
			.slice(0, NEAR),
	);
</script>

<DropdownMenu.Root>
	<DropdownMenu.Trigger>
		{#snippet child({ props })}
			<Button
				{...props}
				variant="ghost"
				size="icon-xs"
				aria-label={t('volume.menu', { name: titleOf(volume) })}
				data-volume-menu><ChevronsUpDown class="text-muted-foreground" /></Button
			>
		{/snippet}
	</DropdownMenu.Trigger>
	<DropdownMenu.Content align="start" class="max-w-96 min-w-64">
		{#if others.length > 0}
			<DropdownMenu.Label>{t('volumes.title')}</DropdownMenu.Label>
			{#each others as other (other.id)}
				<DropdownMenu.Item onSelect={() => goto(resolve(volumePath(other.id)))}>
					<VolumeIcon volume={other} class="text-muted-foreground" />
					<span class="min-w-0 flex-1 truncate">{titleOf(other)}</span>
					{const n = $derived(reading.readIn(other.pages))}
					<span class="text-muted-foreground shrink-0 text-xs tabular-nums"
						>{n === 0 ? t('page.status.unread') : amountOf('volumes.read', n)}</span
					>
				</DropdownMenu.Item>
			{/each}
			<DropdownMenu.Separator />
		{/if}
		<VolumeItems {volume} />
	</DropdownMenu.Content>
</DropdownMenu.Root>
