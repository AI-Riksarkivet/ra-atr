<script lang="ts">
	// The frame that every page stands in: one row on top that says where the person is and what reads, and has help and
	// the person's own settings.
	import type { Snippet } from 'svelte';
	import { page as visited } from '$app/state';
	import { asset, resolve } from '$app/paths';
	import { Button } from '@ui-kit/core/button';
	import { Separator } from '@ui-kit/core/separator';
	import * as Tooltip from '@ui-kit/core/tooltip';
	import { Library, Search } from '@lucide/svelte';
	import { holdBack } from '#lib/held-key.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import { library } from '#lib/library/library.svelte.ts';
	import { serverCopy } from '#lib/library/server-copy.svelte.ts';
	import LogSheet from '#lib/log/LogSheet.svelte';
	import ReportDialog from '#lib/log/ReportDialog.svelte';
	import { opened } from '#lib/opened.ts';
	import DropAnywhere from '#lib/start/DropAnywhere.svelte';
	import { Tips, tip } from '#lib/ui/tips/index.ts';
	import AtWork from './AtWork.svelte';
	import EngineButton from './EngineButton.svelte';
	import EngineDialog from './EngineDialog.svelte';
	import EngineNotice from './EngineNotice.svelte';
	import HelpMenu from './HelpMenu.svelte';
	import KeySheet from './KeySheet.svelte';
	import OtherWindows from './OtherWindows.svelte';
	import Question from './Question.svelte';
	import ReadingEnds from './ReadingEnds.svelte';
	import SaveState from './SaveState.svelte';
	import Settings from './Settings.svelte';
	import Trail from './Trail.svelte';
	import VolumeDialogs from './VolumeDialogs.svelte';

	let { children }: { children: Snippet } = $props();

	const at = (path: '/' | '/catalogue' | '/search') =>
		visited.url.pathname === resolve(path) ? 'page' : undefined;
</script>

<svelte:window onkeydowncapture={holdBack} />

<Tooltip.Provider>
	<a
		href="#main-content"
		class="bg-primary text-primary-foreground focus-visible:ring-ring sr-only z-50 px-3 py-2 text-sm focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus-visible:ring-2"
		onclick={(e) => {
			e.preventDefault();
			document.getElementById('main-content')?.focus();
		}}>{t('nav.skip')}</a
	>

	<!-- What is placed in it, such as words that are only for a screen reader, is held in it as well: else it makes the page
	longer than the window, and all of this could be scrolled out of sight. -->
	<div
		class="relative flex h-svh min-w-0 flex-col overflow-clip print:h-auto print:overflow-visible"
	>
		<header
			class="border-sidebar-border bg-sidebar flex h-12 min-w-0 shrink-0 items-center gap-2 border-b px-2 in-[:fullscreen]:hidden md:gap-3 md:px-3"
			data-print="hide"
		>
			<a
				href={resolve('/')}
				class="hover:bg-control focus-visible:ring-ring flex h-8 shrink-0 items-center gap-2 rounded-md px-2 transition-colors duration-(--duration-fast) outline-none focus-visible:ring-2"
				aria-label={t('nav.home', { app: t('app.title') })}
				aria-current={at('/')}
			>
				<img src={asset('lion.svg')} alt="" class="size-7" draggable="false" />
				<span class={['text-sm leading-none font-medium', opened.volume && 'max-md:hidden']}
					>{t('app.title')}</span
				>
			</a>
			<Separator orientation="vertical" class="data-[orientation=vertical]:h-4 max-md:hidden" />
			<Trail />
			{#if opened.volume}<SaveState volume={opened.volume} />{/if}
			<!-- Below them are the buttons that read and export a volume, which a tip would cover. -->
			<div class="ml-auto flex shrink-0 items-center gap-1" data-tip-side="left">
				{#if library.volumes.length > 0 && !at('/search')}
					<!-- On the search page its field stands right below. -->
					<Button variant="outline" href={resolve('/search')} aria-label={t('search.all')}>
						<Search data-icon="inline-start" /><span class="max-xl:hidden">{t('search.all')}</span
						><span class="max-md:hidden xl:hidden">{t('nav.search')}</span>
					</Button>
				{/if}
				{#if serverCopy.on}
					<!-- The catalogue is searched on this app's own server. -->
					<Button variant="ghost" href={resolve('/catalogue')} aria-current={at('/catalogue')}>
						<Library data-icon="inline-start" /><span class="max-md:sr-only"
							>{t('nav.catalogue')}</span
						>
					</Button>
				{/if}
				<EngineButton />
				<HelpMenu />
				<Settings />
			</div>
		</header>
		<OtherWindows />
		<main
			id="main-content"
			tabindex="-1"
			class="flex min-h-0 w-full min-w-0 flex-1 flex-col overflow-hidden outline-none print:overflow-visible"
		>
			<EngineNotice />
			{@render children()}
		</main>
	</div>

	<EngineDialog />
	<VolumeDialogs />
	<Question />
	<DropAnywhere />
	<AtWork />
	<ReadingEnds />
	<KeySheet />
	<LogSheet />
	<ReportDialog />
	<Tips />
</Tooltip.Provider>
