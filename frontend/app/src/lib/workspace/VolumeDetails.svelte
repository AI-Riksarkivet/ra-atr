<script lang="ts">
	// What the archive says of the volume, or where the examples come from, folded away at the foot of the text.
	import * as Collapsible from '@ui-kit/core/collapsible';
	import { ChevronRight, ExternalLink } from '@lucide/svelte';
	import { t } from '#lib/i18n.svelte.ts';
	import { EXAMPLES } from '#lib/library/examples.ts';
	import type { Volume } from '#lib/library/library.svelte.ts';

	let { volume }: { volume: Volume } = $props();

	const facts = $derived(
		(
			[
				['details.reference', volume.reference],
				['details.date', volume.date],
				['details.creator', volume.info?.creator],
				['details.fonds', volume.info?.fonds_title],
				['details.series', volume.info?.series_title],
				['details.description', volume.info?.description],
			] as const
		).filter(([, value]) => value),
	);

	let open = $state(false);
</script>

{#snippet link(href: string, text: string)}
	<a
		class="focus-visible:ring-ring rounded-xs underline underline-offset-4 outline-none focus-visible:ring-2"
		{href}
		target="_blank"
		rel="external noreferrer"
		>{text}<ExternalLink class="ml-1 inline size-3 align-baseline" /><span class="sr-only"
			>{t('opensNewTab')}</span
		></a
	>
{/snippet}

{#if volume.kind !== 'files'}
	<Collapsible.Root bind:open>
		{#snippet child({ props })}
			<section {...props} class="border-border border-t">
				<Collapsible.Trigger
					class="hover:bg-accent/70 focus-visible:ring-ring flex h-9 w-full items-center gap-2 px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-inset"
				>
					<ChevronRight
						class={['size-4 transition-transform duration-(--duration-fast)', open && 'rotate-90']}
					/>
					{t('details.title')}
				</Collapsible.Trigger>
				<Collapsible.Content>
					<dl
						class="grid max-h-64 grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 overflow-y-auto px-3 pb-3 text-sm"
					>
						{#if volume.kind === 'archive'}
							{#each facts as [key, value] (key)}
								<dt class="text-muted-foreground text-xs leading-5">{t(key)}</dt>
								<dd class="break-words">{value}</dd>
							{/each}
							<dt class="text-muted-foreground text-xs leading-5">{t('details.source')}</dt>
							<dd>
								{@render link(`https://sok.riksarkivet.se/bildvisning/${volume.id}`, volume.id)}
							</dd>
						{:else}
							{#each EXAMPLES as { name, title, source } (name)}
								{#if source}
									<dt class="text-muted-foreground text-xs leading-5">{t(title)}</dt>
									<dd class="break-words">{@render link(source.href, source.text)}</dd>
								{/if}
							{/each}
						{/if}
					</dl>
				</Collapsible.Content>
			</section>
		{/snippet}
	</Collapsible.Root>
{/if}
