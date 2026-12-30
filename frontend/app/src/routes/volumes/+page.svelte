<script lang="ts">
	// Every volume that this browser keeps, the one that was open last first.
	import { Button } from '@ui-kit/core/button';
	import * as Empty from '@ui-kit/core/empty';
	import { Plus } from '@lucide/svelte';
	import { resolve } from '$app/paths';
	import { t } from '#lib/i18n.svelte.ts';
	import { library } from '#lib/library/library.svelte.ts';
	import { opened } from '#lib/opened.ts';
	import DriftingInk from '#lib/shell/DriftingInk.svelte';
	import PageTitle from '#lib/shell/PageTitle.svelte';
	import VolumeCard from '#lib/start/VolumeCard.svelte';
	import { PLATE } from '#lib/ui/plate.ts';

	const volumes = $derived(opened.latestFirst(library.volumes));
</script>

<PageTitle of={[t('volumes.title')]} />

<div class="relative flex min-h-0 w-full min-w-0 flex-1 flex-col">
	<DriftingInk class="text-ink/35" />
	<div class="relative flex w-full min-w-0 flex-1 flex-col overflow-y-auto" data-volumes>
		<!-- What this browser keeps is read in a moment; until then nobody knows whether there is a volume. -->
		{#if library.restored && volumes.length > 0}
			<div class="mx-auto flex w-full max-w-[100rem] flex-col gap-4 p-6">
				<div class="flex min-h-8 items-center justify-between gap-3">
					<h1 class="text-xl font-medium">
						{t('volumes.yours')}
						<span class="text-muted-foreground ml-1 text-sm font-normal tabular-nums"
							>{volumes.length}</span
						>
					</h1>
					<Button href={resolve('/')} data-action="open-more"
						><Plus data-icon="inline-start" />{t('volumes.more')}</Button
					>
				</div>
				<ul class="grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-4">
					{#each volumes as volume (volume.id)}
						<li class="min-w-0"><VolumeCard {volume} /></li>
					{/each}
				</ul>
			</div>
		{:else if library.restored && !library.examplesComing}
			<Empty.Root class={[PLATE, 'my-auto']}>
				<Empty.Header>
					<Empty.Title>{t('volumes.none')}</Empty.Title>
					<Empty.Description>{t('volumes.none.why')}</Empty.Description>
				</Empty.Header>
				<Empty.Content>
					<Button href={resolve('/')}>{t('start.go')}</Button>
				</Empty.Content>
			</Empty.Root>
		{/if}
	</div>
</div>
