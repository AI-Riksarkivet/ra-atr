<script lang="ts">
	// The parts of the app, always in the same place: from each of them the others are one press away. They are places to
	// go to, not something to switch on, and look it: a line under the one that the person is in, on the bar's own edge,
	// and never the filled blue of a button that is on (`CHOSEN`). The lion is the start page, and has its line there.
	import { page as visited } from '$app/state';
	import { asset, resolve } from '$app/paths';
	import { Separator } from '@ui-kit/core/separator';
	import { Images, Library, Search } from '@lucide/svelte';
	import { t } from '#lib/i18n.svelte.ts';
	import { serverCopy } from '#lib/library/server-copy.svelte.ts';
	import { opened } from '#lib/opened.ts';
	import { tip } from '#lib/ui/tips/index.ts';

	const path = $derived(visited.url.pathname);
	/** A volume and its pages belong to the volumes. */
	const inVolumes = $derived(path === resolve('/volumes') || path === resolve('/viewer'));
	const inStart = $derived(path === resolve('/'));
	const inSearch = $derived(path === resolve('/search'));
	const inCatalogue = $derived(path === resolve('/catalogue'));
	/** `page`: this very one. `true`: something that belongs to it is shown. */
	const here = (is: boolean, isItself = is) => (isItself ? 'page' : is ? 'true' : undefined);

	const LINK =
		'focus-visible:ring-ring relative flex h-full items-center gap-1.5 rounded-sm px-2.5 text-sm font-medium transition-colors duration-(--duration-fast) outline-none focus-visible:ring-2 focus-visible:ring-inset';
	const look = (isIn: boolean) => [
		LINK,
		isIn
			? 'text-foreground'
			: 'text-muted-foreground hover:text-foreground after:absolute after:inset-x-1 after:-bottom-px after:h-0.5 after:origin-left after:scale-x-0 after:bg-border-strong after:transition-transform after:duration-(--duration-base) hover:after:scale-x-100 motion-reduce:after:transition-none',
	];
</script>

<!-- One line for all of them: from one place to the next it moves along the bar (`going.ts`). -->
{#snippet line(isIn: boolean)}
	{#if isIn}<span
			class="bg-primary absolute inset-x-1 -bottom-px h-0.5 [view-transition-name:place]"
			aria-hidden="true"
		></span>{/if}
{/snippet}

<!-- The bar keeps as much room for this as it needs at the least: hence no "RA-" and "ATR" on two rows, and a lion that
cannot shrink. A long name in the middle would else lie over it. -->
<nav
	class="flex h-full shrink-0 items-center gap-1 whitespace-nowrap"
	aria-label={t('nav.label')}
	data-parts
	data-glide
>
	<a
		href={resolve('/')}
		class={[look(inStart), 'gap-2']}
		aria-label={t('nav.home', { app: t('app.title') })}
		aria-current={here(inStart)}
	>
		<img src={asset('lion.svg')} alt="" class="size-7 max-w-none" draggable="false" />
		<span class={['text-foreground leading-none', opened.volume && 'max-md:hidden']}
			>{t('app.title')}</span
		>{@render line(inStart)}
	</a>
	<Separator orientation="vertical" class="mx-1 data-[orientation=vertical]:h-4 max-md:hidden" />
	<a
		href={resolve('/volumes')}
		class={look(inVolumes)}
		aria-current={here(inVolumes, path === resolve('/volumes'))}
		><Images class="size-4" aria-hidden="true" />{t('volumes.title')}{@render line(inVolumes)}</a
	>
	<a
		href={resolve('/search')}
		class={look(inSearch)}
		aria-current={here(inSearch)}
		{...tip(t('search.all'))}
		><Search class="size-4" aria-hidden="true" />{t('nav.search')}{@render line(inSearch)}</a
	>
	{#if serverCopy.on}
		<!-- The catalogue is searched on this app's own server. -->
		<a href={resolve('/catalogue')} class={look(inCatalogue)} aria-current={here(inCatalogue)}>
			<Library class="size-4" aria-hidden="true" />{t('nav.catalogue')}
			{@render line(inCatalogue)}
		</a>
	{/if}
</nav>
