<script lang="ts">
	// The parts of the app, always in the same place: from each of them the others are one press away. They are places to
	// go to, not something to switch on, and look it: a line under the one that the person is in, on the bar's own edge,
	// and never the filled blue of a button that is on (`CHOSEN`).
	import { page as visited } from '$app/state';
	import { resolve } from '$app/paths';
	import { Images, Library, Search } from '@lucide/svelte';
	import { t } from '#lib/i18n.svelte.ts';
	import { serverCopy } from '#lib/library/server-copy.svelte.ts';
	import { tip } from '#lib/ui/tips/index.ts';

	const path = $derived(visited.url.pathname);
	/** A volume and its pages belong to the volumes. */
	const inVolumes = $derived(path === resolve('/') || path === resolve('/viewer'));
	const inSearch = $derived(path === resolve('/search'));
	const inCatalogue = $derived(path === resolve('/catalogue'));
	/** `page`: this very one. `true`: something that belongs to it is shown. */
	const here = (is: boolean, isItself = is) => (isItself ? 'page' : is ? 'true' : undefined);

	const LINK =
		'focus-visible:ring-ring relative flex h-full items-center gap-1.5 rounded-sm px-2.5 text-sm font-medium transition-colors duration-(--duration-fast) outline-none after:absolute after:inset-x-1 after:-bottom-px after:h-0.5 focus-visible:ring-2 focus-visible:ring-inset';
	const look = (isIn: boolean) => [
		LINK,
		isIn
			? 'text-foreground after:bg-primary'
			: 'text-muted-foreground hover:text-foreground hover:after:bg-border-strong',
	];
</script>

<nav class="flex h-full shrink-0 items-center gap-1" aria-label={t('nav.label')} data-parts>
	<a
		href={resolve('/')}
		class={look(inVolumes)}
		aria-current={here(inVolumes, path === resolve('/'))}
		><Images class="size-4" aria-hidden="true" />{t('volumes.title')}</a
	>
	<a
		href={resolve('/search')}
		class={look(inSearch)}
		aria-current={here(inSearch)}
		{...tip(t('search.all'))}><Search class="size-4" aria-hidden="true" />{t('nav.search')}</a
	>
	{#if serverCopy.on}
		<!-- The catalogue is searched on this app's own server. -->
		<a href={resolve('/catalogue')} class={look(inCatalogue)} aria-current={here(inCatalogue)}
			><Library class="size-4" aria-hidden="true" />{t('nav.catalogue')}</a
		>
	{/if}
</nav>
