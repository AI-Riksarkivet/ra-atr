<script lang="ts">
	// Go to a volume or a part of the app, or have it do something, by typing some of its name. What can be done with the
	// open page has keys of its own, and is not here.
	import { resolve } from '$app/paths';
	import { goto } from '$app/navigation';
	import { appearance } from '@ui-kit/core/appearance';
	import * as Command from '@ui-kit/core/command';
	import {
		BookOpen,
		Compass,
		House,
		Images,
		Keyboard,
		MessageSquareWarning,
		Moon,
		Replace,
		ScanText,
		ScrollText,
		Search,
		Sun,
	} from '@lucide/svelte';
	import { volumePath } from '#lib/addresses.ts';
	import { amountOf } from '#lib/amounts.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import { EVERYWHERE } from '#lib/keys.ts';
	import { library, titleOf } from '#lib/library/library.svelte.ts';
	import { ownWords } from '#lib/library/own-words.svelte.ts';
	import { logSheet } from '#lib/log/log-sheet.svelte.ts';
	import { reportDialog } from '#lib/log/report-dialog.svelte.ts';
	import { opened } from '#lib/opened.ts';
	import { find } from '#lib/search/find.svelte.ts';
	import { tour } from '#lib/tour/tour.svelte.ts';
	import { GUIDE } from '#lib/version.ts';
	import { engineDialog } from './engine-dialog.svelte.ts';
	import { fits } from './go-to.ts';
	import { goTo } from './go-to.svelte.ts';
	import { keySheet } from './key-sheet.svelte.ts';
	import VolumeIcon from './VolumeIcon.svelte';

	/** So many volumes are shown; typing more of a name finds the others. */
	const NEAR = 7;

	const volumes = $derived(
		opened
			.latestFirst(library.volumes)
			.filter((volume) =>
				fits(goTo.typed, titleOf(volume), volume.reference ?? '', volume.date ?? ''),
			)
			.slice(0, NEAR),
	);
	const places = $derived(
		[
			{ name: t('goto.start'), icon: House, run: () => goto(resolve('/')) },
			{ name: t('volumes.title'), icon: Images, run: () => goto(resolve('/volumes')) },
			{ name: t('search.all'), icon: Search, run: () => goto(resolve('/search')) },
		].filter(({ name }) => fits(goTo.typed, name)),
	);
	const isDark = $derived(appearance.dark);
	const deeds = $derived(
		[
			{ name: t('goto.engine'), icon: ScanText, run: () => engineDialog.show() },
			{
				name: t(isDark ? 'goto.light' : 'goto.dark'),
				icon: isDark ? Sun : Moon,
				run: () => appearance.set({ mode: isDark ? 'light' : 'dark' }),
			},
			{ name: t('own.open'), icon: Replace, run: () => (ownWords.isOpen = true) },
			{ name: t('tour.begin'), icon: Compass, run: () => tour.begin() },
			{
				name: t('help.guide'),
				icon: BookOpen,
				run: () => window.open(GUIDE, '_blank', 'noopener,noreferrer'),
			},
			{
				name: t('keys.title'),
				icon: Keyboard,
				key: EVERYWHERE.sheet.press[0],
				run: () => (keySheet.open = true),
			},
			{ name: t('log.title'), icon: ScrollText, run: () => (logSheet.open = true) },
			{
				name: t('report.title'),
				icon: MessageSquareWarning,
				run: () => (reportDialog.open = true),
			},
		].filter(({ name }) => fits(goTo.typed, name)),
	);
	/** What no name has may stand on a page. */
	const words = $derived(goTo.typed.trim());

	function searchFor(): void {
		find.query = words;
		void goto(resolve('/search'));
	}

	function choose(run: () => unknown): void {
		goTo.open = false;
		void run();
	}
</script>

<Command.Dialog
	bind:open={goTo.open}
	label={t('goto.title')}
	description={t('goto.about')}
	shouldFilter={false}
>
	<Command.Input bind:value={goTo.typed} placeholder={t('goto.about')} hint="Esc" />
	<Command.List aria-label={t('goto.title')}>
		{#if volumes.length > 0}
			<Command.Group heading={t('volumes.title')}>
				{#each volumes as volume (volume.id)}
					<Command.Item
						value={volume.id}
						onSelect={() => choose(() => goto(resolve(volumePath(volume.id))))}
					>
						<VolumeIcon {volume} />
						<span class="min-w-0 flex-1 truncate">{titleOf(volume)}</span>
						<span class="text-muted-foreground shrink-0 text-xs tabular-nums"
							>{volume.reference ?? amountOf('pages', volume.pages.length)}</span
						>
					</Command.Item>
				{/each}
			</Command.Group>
		{/if}
		{#each [{ heading: t('nav.label'), rows: places }, { heading: t('goto.deeds'), rows: deeds }] as { heading, rows } (heading)}
			{#if rows.length > 0}
				<Command.Group {heading}>
					{#each rows as row (row.name)}
						<Command.Item value={row.name} onSelect={() => choose(row.run)}>
							<row.icon aria-hidden="true" />{row.name}
							{#if 'key' in row}<Command.Shortcut>{row.key}</Command.Shortcut>{/if}
						</Command.Item>
					{/each}
				</Command.Group>
			{/if}
		{/each}
		{#if words}
			<Command.Group heading={t('nav.search')}>
				<Command.Item value="search" onSelect={() => choose(searchFor)}>
					<Search aria-hidden="true" /><span class="truncate">{t('goto.search', { words })}</span>
				</Command.Item>
			</Command.Group>
		{/if}
	</Command.List>
</Command.Dialog>
