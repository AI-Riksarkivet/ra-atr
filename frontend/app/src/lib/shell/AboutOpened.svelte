<script lang="ts">
	// Beside the name of what is open: what there is to know of it. That is what an example is, where it is from and what
	// it is good to try; what the archive says of a page's volume; and of a page of the person's own, which file it is,
	// and what a list that came with it says.
	import { Button } from '@ui-kit/core/button';
	import * as Popover from '@ui-kit/core/popover';
	import { ExternalLink, Info } from '@lucide/svelte';
	import { plainName } from '@ra-atr/document';
	import { getLocale, t } from '#lib/i18n.svelte.ts';
	import { EXAMPLES, type Example } from '#lib/library/examples.ts';
	import { scanName, type Volume } from '#lib/library/library.svelte.ts';
	import type { ImageDocument } from '#lib/types.ts';

	let {
		volume,
		page,
	}: {
		volume: Volume;
		/** The one that is open; none is in the gallery. */
		page: ImageDocument | undefined;
	} = $props();

	const label = $derived(t(page ? 'details.page' : 'details.title'));
	/** The one that is open, if it is one of the app's. */
	const example = $derived(
		volume.kind === 'examples' && page ? EXAMPLES[page.pageNumber - 1] : undefined,
	);
	/** The size of the whole scan, also where the page is a part of it. */
	const size = $derived(page?.part?.scan ?? page?.imageSize);
	const facts = $derived(
		(volume.kind === 'archive'
			? ([
					['details.reference', volume.reference],
					['details.date', volume.date],
					['details.creator', volume.info?.creator],
					['details.fonds', volume.info?.fonds_title],
					['details.series', volume.info?.series_title],
					['details.description', volume.info?.description],
				] as const)
			: volume.kind === 'library'
				? ([
						['details.pageName', page && scanName(page, volume)],
						['details.size', size && t('details.pixels', { ...size })],
						['details.credit', volume.origin?.credit],
					] as const)
				: ([
						['details.called', page?.about?.title],
						['details.date', page?.about?.date],
						['details.reference', page?.about?.reference],
						['details.file', page?.name],
						['details.size', size && t('details.pixels', { ...size })],
					] as const)
		).filter(([, value]) => value),
	);
	/** `CC BY-NC 4.0` for the licences that all know; the address itself for others. */
	const licenceName = (address: string): string => {
		const [, name, version] =
			/creativecommons\.org\/licenses\/([a-z-]+)\/([\d.]+)/.exec(address) ?? [];
		if (name) return `CC ${name.toUpperCase()} ${version}`;
		return /creativecommons\.org\/publicdomain\//.test(address)
			? 'Public domain'
			: address.replace(/^https:\/\//, '');
	};
	/** What the archive calls it: the page that is open, or the volume. */
	const inArchive = $derived(page ? plainName(page.name) : volume.id);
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

{#if page || volume.kind !== 'files'}
	<Popover.Root>
		<Popover.Trigger>
			{#snippet child({ props })}
				<Button {...props} variant="ghost" size="icon-xs" aria-label={label} data-about
					><Info class="text-muted-foreground" /></Button
				>
			{/snippet}
		</Popover.Trigger>
		<Popover.Content
			align="start"
			class="max-h-(--bits-popover-content-available-height) w-96 overflow-y-auto p-3 text-sm"
			aria-label={label}
			data-details
		>
			{#if example}
				<div class="grid gap-2">
					<h2 class="font-medium">{example.title[getLocale()]}</h2>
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
					{#if volume.kind === 'archive'}
						<dt class="text-muted-foreground text-xs leading-5">{t('details.source')}</dt>
						<dd>
							{@render link({
								text: inArchive,
								href: `https://sok.riksarkivet.se/bildvisning/${inArchive}`,
							})}
						</dd>
					{:else if volume.origin}
						{const { address, rights } = $derived(volume.origin)}
						<dt class="text-muted-foreground text-xs leading-5">{t('details.licence.of')}</dt>
						<dd>
							{#if rights}{@render link({ text: licenceName(rights), href: rights })}{:else}{t(
									'details.licence.unsaid',
								)}{/if}
						</dd>
						<dt class="text-muted-foreground text-xs leading-5">{t('details.manifest')}</dt>
						<dd>{@render link({ text: new URL(address).host, href: address })}</dd>
					{/if}
				</dl>
			{/if}
		</Popover.Content>
	</Popover.Root>
{/if}
