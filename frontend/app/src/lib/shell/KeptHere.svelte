<script lang="ts">
	// What the app keeps on this computer, by name and with the room it takes, and the one button that removes all of it.
	import { Button } from '@ui-kit/core/button';
	import { Dialog } from '@ui-kit/core/dialog';
	import { ScanText } from '@lucide/svelte';
	import { megabytes } from '#lib/amounts.ts';
	import { modelsHere } from '#lib/engine/engines.ts';
	import { getLocale, t } from '#lib/i18n.svelte.ts';
	import { library, titleOf } from '#lib/library/library.svelte.ts';
	import { serverCopy } from '#lib/library/server-copy.svelte.ts';
	import { clearOut } from './clear-out.svelte.ts';
	import { ask } from './question.svelte.ts';
	import VolumeIcon from './VolumeIcon.svelte';

	let { open = $bindable(false) }: { open?: boolean } = $props();

	const id = $props.id();

	const measured = $derived.by(async () => {
		if (!open) return null;
		const [volumes, models] = await Promise.all([
			Promise.all(
				library.volumes.map(async (volume) => ({ volume, bytes: await library.sizeOf(volume) })),
			),
			modelsHere().catch(() => []),
		]);
		const total = [...volumes, ...models].reduce((sum, { bytes }) => sum + bytes, 0);
		// The largest first: it is looked at when the disk is getting full.
		const bySize = (one: { bytes: number }, other: { bytes: number }) => other.bytes - one.bytes;
		return { volumes: volumes.toSorted(bySize), models: models.toSorted(bySize), total };
	});

	const MEGA = 1e6;
	const room = (bytes: number): string =>
		bytes < MEGA ? `< ${megabytes(1, getLocale())}` : megabytes(bytes / MEGA, getLocale());

	async function removeAll(): Promise<void> {
		const isSure = await ask({
			title: t('here.remove.title'),
			body: [t('here.remove.body'), serverCopy.on && t('here.remove.server')]
				.filter(Boolean)
				.join(' '),
			warning: t('here.remove.warning'),
			yes: t('here.remove'),
			destructive: true,
		});
		if (isSure) clearOut.start();
	}
</script>

{#snippet size(bytes: number)}
	<span class="text-muted-foreground ms-auto shrink-0 text-xs tabular-nums">{room(bytes)}</span>
{/snippet}

<Dialog.Root bind:open>
	<Dialog.Content class="flex max-h-[80svh] max-w-lg flex-col gap-5 overflow-hidden" data-kept-here>
		<div class="flex flex-col gap-1.5">
			<Dialog.Title>{t('here')}</Dialog.Title>
			<Dialog.Description>{t('here.about')}</Dialog.Description>
		</div>
		<svelte:boundary>
			{const all = $derived(await measured)}
			{#if all}
				<div class="-mx-1 flex min-h-0 flex-col gap-5 overflow-y-auto px-1">
					{#if all.volumes.length > 0}
						<section class="flex flex-col gap-1.5" aria-labelledby="{id}-volumes">
							<h3 id="{id}-volumes" class="text-sm font-medium">{t('volumes.title')}</h3>
							<ul class="divide-border border-border divide-y rounded-lg border">
								{#each all.volumes as { volume, bytes } (volume.id)}
									<li class="flex items-center gap-2 px-3 py-2 text-sm">
										<VolumeIcon {volume} class="text-muted-foreground size-4 shrink-0" />
										<span class="truncate" title={titleOf(volume)}>{titleOf(volume)}</span>
										{@render size(bytes)}
									</li>
								{/each}
							</ul>
						</section>
					{/if}
					{#if all.models.length > 0}
						<section class="flex flex-col gap-1.5" aria-labelledby="{id}-models">
							<h3 id="{id}-models" class="text-sm font-medium">{t('here.models')}</h3>
							<ul class="divide-border border-border divide-y rounded-lg border">
								{#each all.models as { name, bytes } (name)}
									<li class="flex items-center gap-2 px-3 py-2 text-sm">
										<ScanText class="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
										<span class="truncate"
											>{typeof name === 'string'
												? t(name === 'finders' ? 'here.finders' : `small.${name}`)
												: name[getLocale()]}</span
										>
										{@render size(bytes)}
									</li>
								{/each}
							</ul>
						</section>
					{/if}
					<p class="flex gap-2 px-3 text-sm font-medium" data-in-all>
						{t('here.inAll')}
						<span class="ms-auto tabular-nums">{room(all.total)}</span>
					</p>
				</div>
			{/if}
			{#snippet pending()}
				<p class="text-muted-foreground text-sm">{t('here.measuring')}</p>
			{/snippet}
		</svelte:boundary>
		<div class="flex flex-wrap justify-end gap-2">
			<Button variant="secondary" onclick={() => (open = false)}>{t('done')}</Button>
			<Button variant="destructive" onclick={removeAll} data-action="remove-everything"
				>{t('here.remove')}</Button
			>
		</div>
	</Dialog.Content>
</Dialog.Root>
