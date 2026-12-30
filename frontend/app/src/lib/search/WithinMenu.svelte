<script lang="ts">
	// Which volumes are searched: all or some of them, and where a word is replaced just one.
	import { Button } from '@ui-kit/core/button';
	import * as DropdownMenu from '@ui-kit/core/dropdown-menu';
	import { ChevronDown } from '@lucide/svelte';
	import { t } from '#lib/i18n.svelte.ts';
	import { library, titleOf } from '#lib/library/library.svelte.ts';
	import { opened } from '#lib/opened.ts';
	import ManyMenu from '#lib/ui/many-menu/ManyMenu.svelte';
	import { find } from './find.svelte.ts';

	let { one }: { /** Just one is chosen, and not all of them. */ one: boolean } = $props();

	const volumes = $derived(opened.latestFirst(library.volumes));
	const chosen = $derived(library.volume(find.within ?? ''));
	const label = $derived(t('search.all.within'));
</script>

{#if one && chosen}
	<DropdownMenu.Root>
		<DropdownMenu.Trigger>
			{#snippet child({ props })}
				<Button
					{...props}
					variant="secondary"
					size="sm"
					class="w-full min-w-0 justify-between font-normal"
					aria-label={t('many.said', { label, said: titleOf(chosen) })}
					data-within
				>
					<span class="min-w-0 truncate"
						><span class="opacity-75">{label}:</span>
						<span class="font-medium">{titleOf(chosen)}</span></span
					>
					<ChevronDown class="-mx-0.5 opacity-70" />
				</Button>
			{/snippet}
		</DropdownMenu.Trigger>
		<DropdownMenu.Content align="start" class="max-h-80 max-w-96 min-w-52 overflow-y-auto">
			<DropdownMenu.RadioGroup
				aria-label={label}
				bind:value={() => chosen.id, (to) => (find.within = to)}
			>
				{#each volumes as volume (volume.id)}
					<DropdownMenu.RadioItem value={volume.id}
						><span class="truncate">{titleOf(volume)}</span></DropdownMenu.RadioItem
					>
				{/each}
			</DropdownMenu.RadioGroup>
		</DropdownMenu.Content>
	</DropdownMenu.Root>
{:else}
	<ManyMenu
		{label}
		choices={volumes.map((volume) => ({ value: volume.id, name: titleOf(volume) }))}
		bind:chosen={() => find.volumes, (ids) => (find.volumes = ids)}
		all={t('search.all.everywhere')}
		data-many="volumes"
		wide
	/>
{/if}
