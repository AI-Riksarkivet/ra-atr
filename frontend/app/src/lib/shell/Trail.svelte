<script lang="ts">
	// Where the person is: the volume that is open and the page of it. The volume's name leads back up to its pages, and the
	// menu beside it to the other volumes. The last has a button that tells what it is.
	import { resolve } from '$app/paths';
	import * as Breadcrumb from '@ui-kit/core/breadcrumb';
	import { Button } from '@ui-kit/core/button';
	import { volumePath } from '#lib/addresses.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import { keyOf, PAGE_KEYS } from '#lib/keys.ts';
	import { library, titleOf } from '#lib/library/library.svelte.ts';
	import { opened } from '#lib/opened.ts';
	import { numberOf } from '#lib/scans/pages.ts';
	import { JOINED } from '#lib/ui/joined.ts';
	import { tip } from '#lib/ui/tips/index.ts';
	import AboutOpened from './AboutOpened.svelte';
	import VolumeMenu from './VolumeMenu.svelte';

	const volume = $derived(opened.volume);
	/** A volume of one page is that page. */
	const page = $derived(volume && !library.isOnePage(volume) ? opened.page : undefined);
</script>

{#if volume}
	<Breadcrumb.Root label={t('trail.label')} data-trail>
		<Breadcrumb.List class="flex-nowrap">
			<Breadcrumb.Item class="gap-0.5">
				<div class={[JOINED, 'max-w-88 min-w-0 shrink!']}>
					{#if page}
						<Button
							variant="secondary"
							size="sm"
							class="min-w-0 shrink"
							href={resolve(volumePath(volume.id))}
							aria-keyshortcuts={keyOf(PAGE_KEYS.gallery)}
							{...tip(t('trail.pages'))}
							><span class="truncate leading-5">{titleOf(volume)}</span></Button
						>
					{/if}
					<VolumeMenu {volume} named={!page} />
				</div>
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
		</Breadcrumb.List>
	</Breadcrumb.Root>
{/if}
