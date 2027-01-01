<script lang="ts">
	// The frame that every page stands in: one row on top that says where the person is and what reads, and has help and
	// the person's own settings.
	import type { Snippet } from 'svelte';
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import * as Tooltip from '@ui-kit/core/tooltip';
	import { holdBack } from '#lib/held-key.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import LogSheet from '#lib/log/LogSheet.svelte';
	import ReportDialog from '#lib/log/ReportDialog.svelte';
	import { opened } from '#lib/opened.ts';
	import DropAnywhere from '#lib/start/DropAnywhere.svelte';
	import { Tips, tip } from '#lib/ui/tips/index.ts';
	import AtWork from './AtWork.svelte';
	import DriftingInk from './DriftingInk.svelte';
	import { startMovements } from '#lib/ui/movements.ts';
	import EngineButton from './EngineButton.svelte';
	import EngineDialog from './EngineDialog.svelte';
	import EngineNotice from './EngineNotice.svelte';
	import { goTo } from './go-to.svelte.ts';
	import HelpMenu from './HelpMenu.svelte';
	import KeySheet from './KeySheet.svelte';
	import OtherWindows from './OtherWindows.svelte';
	import Question from './Question.svelte';
	import Parts from './Parts.svelte';
	import ReadingEnds from './ReadingEnds.svelte';
	import SaveState from './SaveState.svelte';
	import Settings from './Settings.svelte';
	import Trail from './Trail.svelte';
	import VolumeDialogs from './VolumeDialogs.svelte';
	import WayBack from './WayBack.svelte';

	onMount(startMovements);
	onMount(() => goTo.prepare());

	let { children }: { children: Snippet } = $props();

	/** It has a background of its own, which begins at the window's top: the header lies over it. */
	const isStart = $derived(page.url.pathname === resolve('/'));
</script>

<svelte:window onkeydowncapture={holdBack} onkeydown={goTo.onkeydown} />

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
		<!-- One for all the pages: it goes on as it was from each of them to the next. -->
		{#if !isStart}<DriftingInk />{/if}
		<header
			class={[
				'sheet relative m-1.5 mb-0 flex h-12 min-w-0 shrink-0 items-center gap-2 px-2 in-[:fullscreen]:hidden md:gap-3 md:px-3',
				isStart && 'z-10',
			]}
			data-print="hide"
		>
			<div class="flex h-full flex-1 basis-0 items-center gap-2 md:gap-3"><Parts /><WayBack /></div>
			<!-- What is open stands in the middle, as the name of a window does: it is not one more of the app's parts. -->
			<div class="flex min-w-0 items-center gap-2 md:gap-3">
				<Trail />
				{#if opened.volume}<SaveState volume={opened.volume} />{/if}
			</div>
			<!-- Below them are the buttons that read and export a volume, which a tip would cover. -->
			<div class="flex flex-1 basis-0 items-center justify-end gap-1" data-tip-side="left">
				<EngineButton />
				<HelpMenu />
				<Settings />
			</div>
		</header>
		<OtherWindows />
		<main
			id="main-content"
			tabindex="-1"
			class={[
				'relative flex min-h-0 w-full min-w-0 flex-1 flex-col overflow-hidden outline-none print:overflow-visible',
				isStart && '-mt-13.5',
			]}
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
	{#if goTo.window}<goTo.window />{/if}
	<LogSheet />
	<ReportDialog />
	<Tips />
</Tooltip.Provider>
