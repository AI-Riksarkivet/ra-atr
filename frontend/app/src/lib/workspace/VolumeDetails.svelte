<script lang="ts">
	// What there is to know of what one looks at, folded away at the foot of the text: what the archive says of its
	// volume, or what an example is, where it comes from, and what it is good to try.
	import * as Collapsible from '@ui-kit/core/collapsible';
	import { ChevronRight, ExternalLink } from '@lucide/svelte';
	import { getLocale, t } from '#lib/i18n.svelte.ts';
	import { keep, recall } from '#lib/kept.ts';
	import { EXAMPLES, type Example } from '#lib/library/examples.ts';
	import type { Volume } from '#lib/library/library.svelte.ts';
	import type { ImageDocument } from '#lib/types.ts';

	let {
		volume,
		page,
	}: {
		volume: Volume;
		/** The one that is open; none is in the gallery. */
		page?: ImageDocument;
	} = $props();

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
	/** The one that is open, if it is one of the app's. */
	const example = $derived(volume.kind === 'examples' && page && EXAMPLES[page.pageNumber - 1]);

	/** An example is there to learn from, so what it is stands open until it is folded away. It then stays so. */
	const SHUT = 'ra-atr-example-shut';
	let isExampleOpen = $state(!recall(SHUT));
	let isOpen = $state(false);
	function show(isShown: boolean): void {
		if (!example) return void (isOpen = isShown);
		isExampleOpen = isShown;
		keep(SHUT, isShown ? undefined : 'shut');
	}
</script>

{#snippet link({ text, href }: { text: string; href: string })}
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

{#snippet origin({ source, terms }: Example)}
	<p class="text-muted-foreground text-xs leading-5 break-words">
		{#if source}{@render link(source)}{/if}
		{source ? `· ${t('details.licence')}` : t('details.licence')}
		{@render link(terms)}
	</p>
{/snippet}

{#if volume.kind !== 'files'}
	<Collapsible.Root bind:open={() => (example ? isExampleOpen : isOpen), show}>
		{#snippet child({ props })}
			<section {...props} class="border-border border-t" data-details>
				<Collapsible.Trigger
					class="hover:bg-accent/70 focus-visible:ring-ring flex h-9 w-full items-center gap-2 px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-inset"
				>
					<ChevronRight
						class={[
							'size-4 transition-transform duration-(--duration-fast)',
							(example ? isExampleOpen : isOpen) && 'rotate-90',
						]}
					/>
					{t(example ? 'details.page' : 'details.title')}
				</Collapsible.Trigger>
				<Collapsible.Content>
					<div class="max-h-64 overflow-y-auto px-3 pb-3 text-sm">
						{#if example}
							<div class="grid gap-2">
								<p>{example.about[getLocale()]}</p>
								<p>
									<strong class="font-medium">{t('details.try')}</strong>
									{example.try[getLocale()]}
								</p>
								{@render origin(example)}
							</div>
						{:else if volume.kind === 'examples'}
							<dl class="grid gap-3">
								{#each EXAMPLES as other (other.name)}
									<div>
										<dt class="font-medium">{other.title[getLocale()]}</dt>
										<dd class="grid gap-0.5">
											<p>{other.about[getLocale()]}</p>
											{@render origin(other)}
										</dd>
									</div>
								{/each}
							</dl>
						{:else}
							<dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
								{#each facts as [key, value] (key)}
									<dt class="text-muted-foreground text-xs leading-5">{t(key)}</dt>
									<dd class="break-words">{value}</dd>
								{/each}
								<dt class="text-muted-foreground text-xs leading-5">{t('details.source')}</dt>
								<dd>
									{@render link({
										text: volume.id,
										href: `https://sok.riksarkivet.se/bildvisning/${volume.id}`,
									})}
								</dd>
							</dl>
						{/if}
					</div>
				</Collapsible.Content>
			</section>
		{/snippet}
	</Collapsible.Root>
{/if}
