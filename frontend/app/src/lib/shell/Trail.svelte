<script lang="ts">
	// Where the person is: the volumes, the one that is open, the page of it; and the way back to a search. What stands before the last leads back up,
	// and the menu beside the volume's name leads to the others. The last has a button that tells what it is.
	import { afterNavigate } from '$app/navigation';
	import { page as visited } from '$app/state';
	import { resolve } from '$app/paths';
	import { ArrowLeft } from '@lucide/svelte';
	import * as Breadcrumb from '@ui-kit/core/breadcrumb';
	import { Button } from '@ui-kit/core/button';
	import { volumePath } from '#lib/addresses.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import { keyOf, PAGE_KEYS } from '#lib/keys.ts';
	import { titleOf } from '#lib/library/library.svelte.ts';
	import { opened } from '#lib/opened.ts';
	import { numberOf } from '#lib/scans/pages.ts';
	import { tip } from '#lib/ui/tips/index.ts';
	import AboutOpened from './AboutOpened.svelte';
	import VolumeMenu from './VolumeMenu.svelte';

	const volume = $derived(opened.volume);
	/** A volume of one page is that page. */
	const page = $derived(volume && volume.pages.length > 1 ? opened.page : undefined);
	const isIn = (path: '/' | '/catalogue' | '/search'): boolean =>
		visited.url.pathname === resolve(path);
	/** The volume that a search has led to, until the person has been among the volumes again. */
	let fromSearch = $state<string | null>(null);
	const isFound = $derived(volume !== undefined && fromSearch === volume.id);
	afterNavigate((visit) => {
		if (isIn('/') || isIn('/catalogue')) fromSearch = null;
		if (visit.from?.url.pathname !== resolve('/search') || !opened.volumeId) return;
		// Who goes back in the browser comes to where they were before they searched.
		const isBack = visit.type === 'popstate' && visit.delta < 0;
		fromSearch = isBack ? null : opened.volumeId;
	});
</script>

{#if isFound}
	<!-- The path says where the page belongs, however the person came to it: the way back stands by itself. -->
	<Button
		variant="secondary"
		size="sm"
		href={resolve('/search')}
		class="shrink-0"
		data-action="back-to-found"><ArrowLeft data-icon="inline-start" />{t('trail.found')}</Button
	>
{/if}
<Breadcrumb.Root label={t('trail.label')} data-trail>
	<Breadcrumb.List class="flex-nowrap">
		{#if isIn('/catalogue')}
			<Breadcrumb.Item>
				<Breadcrumb.Page class="font-medium">{t('nav.catalogue')}</Breadcrumb.Page>
			</Breadcrumb.Item>
		{:else if isIn('/search')}
			<Breadcrumb.Item>
				<Breadcrumb.Page class="font-medium">{t('nav.search')}</Breadcrumb.Page>
			</Breadcrumb.Item>
		{:else}
			<!-- On a phone the lion alone leads home. -->
			<Breadcrumb.Item class="shrink-0 max-md:hidden">
				{#if isIn('/')}
					<Breadcrumb.Page class="font-medium">{t('volumes.title')}</Breadcrumb.Page>
				{:else}
					<Breadcrumb.Link href={resolve('/')} class="py-1">{t('volumes.title')}</Breadcrumb.Link>
				{/if}
			</Breadcrumb.Item>
		{/if}
		{#if volume}
			<Breadcrumb.Separator class="max-md:hidden" />
			<Breadcrumb.Item class="gap-0.5">
				{#if page}
					<Breadcrumb.Link
						href={resolve(volumePath(volume.id))}
						class="max-w-80 py-1"
						aria-keyshortcuts={keyOf(PAGE_KEYS.gallery)}
						{...tip(t('trail.pages'))}>{titleOf(volume)}</Breadcrumb.Link
					>
				{:else}
					<Breadcrumb.Page class="max-w-80 font-medium">{titleOf(volume)}</Breadcrumb.Page>
				{/if}
				<VolumeMenu {volume} />
				{#if !page}<AboutOpened {volume} page={opened.page} />{/if}
			</Breadcrumb.Item>
			{#if page}
				<Breadcrumb.Separator />
				<Breadcrumb.Item class="shrink-0 gap-0.5">
					<!-- Which side of the scan it is stands in the page field, and is to be seen in the strip. -->
					<Breadcrumb.Page class="font-medium tabular-nums"
						><span aria-hidden="true">{t('page.number', { n: page.pageNumber })}</span><span
							class="sr-only">{t('page.number', { n: numberOf(page) })}</span
						></Breadcrumb.Page
					>
					<AboutOpened {volume} {page} />
				</Breadcrumb.Item>
			{/if}
		{/if}
	</Breadcrumb.List>
</Breadcrumb.Root>
