<script lang="ts">
	// On the open volume's name, or beside it where that leads to its pages: the other volumes to go to, what can be done
	// with this one, and where it is kept.
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { Button } from '@ui-kit/core/button';
	import * as DropdownMenu from '@ui-kit/core/dropdown-menu';
	import { StatusMark } from '@ui-kit/core/status-mark';
	import { ChevronDown } from '@lucide/svelte';
	import { volumePath } from '#lib/addresses.ts';
	import { amountOf } from '#lib/amounts.ts';
	import { reading } from '#lib/engine/reading.svelte.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import { library, titleOf, type Volume } from '#lib/library/library.svelte.ts';
	import { keptInWords } from './kept-in-words.ts';
	import VolumeIcon from './VolumeIcon.svelte';
	import VolumeItems from './VolumeItems.svelte';

	let {
		volume,
		named,
	}: {
		volume: Volume;
		/** The button has the volume's name on it. */
		named: boolean;
	} = $props();

	/** All of them are on the start page. */
	const NEAR = 8;
	const others = $derived(
		library.volumes
			.filter(({ id }) => id !== volume.id)
			.toReversed()
			.slice(0, NEAR),
	);
	const kept = $derived(keptInWords(volume));
</script>

<DropdownMenu.Root>
	<DropdownMenu.Trigger>
		{#snippet child({ props })}
			<Button
				{...props}
				variant="secondary"
				size={named ? 'sm' : 'icon-sm'}
				class={named ? 'min-w-0 shrink' : undefined}
				aria-label={t('volume.menu', { name: titleOf(volume) })}
				aria-current={named ? 'page' : undefined}
				data-volume-menu
				>{#if named}<span class="truncate leading-5">{titleOf(volume)}</span>{/if}<ChevronDown
					class="text-muted-foreground"
				/></Button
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
		<DropdownMenu.Separator />
		<div
			class="text-muted-foreground flex max-w-72 items-start gap-2 px-2 py-1.5 text-xs"
			data-kept
		>
			<StatusMark tone={kept.tone} class="mx-1 mt-1" />
			<span class="flex flex-col gap-1 text-pretty"
				><span class="text-foreground">{kept.words}</span>{kept.why ?? ''}</span
			>
		</div>
	</DropdownMenu.Content>
</DropdownMenu.Root>
