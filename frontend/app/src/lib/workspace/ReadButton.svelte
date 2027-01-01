<script lang="ts">
	// Has the open page read, and stops that while it is under way; beside it what else can be read, and with what. The
	// button stays where it is and as wide as it is, whatever it says.
	import { Button } from '@ui-kit/core/button';
	import * as DropdownMenu from '@ui-kit/core/dropdown-menu';
	import { ChevronDown, ScanText } from '@lucide/svelte';
	import { engine } from '#lib/engine/engine.svelte.ts';
	import { reading } from '#lib/engine/reading.svelte.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import { keyOf, PAGE_KEYS } from '#lib/keys.ts';
	import type { Volume } from '#lib/library/library.svelte.ts';
	import { isOfRegions } from '#lib/reader-document.ts';
	import { engineDialog } from '#lib/shell/engine-dialog.svelte.ts';
	import { archiveText } from '#lib/transcriptions/archive-text.svelte.ts';
	import type { ImageDocument } from '#lib/types.ts';
	import { JOINED } from '#lib/ui/joined.ts';
	import { aboutText, isByHand } from '#lib/library/versions.ts';
	import { tip } from '#lib/ui/tips/index.ts';
	import { downloadFirst, readPage, readPages, volumeLabel } from './read.ts';
	import StopIcon from '#lib/ui/StopIcon.svelte';

	let { volume, page }: { volume: Volume; page: ImageDocument } = $props();

	const SAYS = [
		{ label: 'read.page', Icon: ScanText },
		{ label: 'read.again', Icon: ScanText },
		{ label: 'read.stop', Icon: null },
	] as const;

	const underWay = $derived(reading.isAsked(page));
	const says = $derived(
		underWay
			? 'read.stop'
			: page.groups.length > 0 && !isByHand(aboutText(page))
				? 'read.again'
				: 'read.page',
	);
	const size = $derived(underWay ? null : downloadFirst());
	const unread = $derived(reading.unread(volume.pages).length);
	const hasRegions = $derived(!underWay && isOfRegions(page));
	const inArchive = $derived(archiveText.leftIn(volume).length);
	const hasMore = $derived(volume.pages.length > 1 && unread > 0);
</script>

<div class={JOINED}>
	<Button
		variant="secondary"
		class="@max-4xl/tools:w-8 @max-4xl/tools:px-0!"
		disabled={!underWay && !!page.imageError}
		aria-keyshortcuts={underWay ? undefined : keyOf(PAGE_KEYS.read)}
		{...size ? tip(t('read.loads', { size })) : {}}
		onclick={({ detail }: MouseEvent) => {
			if (!underWay) void readPage(page);
			// The second click of two that were meant for the reading.
			else if (detail < 2) reading.stop();
		}}
		data-action={underWay ? 'stop' : 'transcribe'}
	>
		<span class="grid justify-items-center">
			{#each SAYS as { label, Icon } (label)}
				<span
					class={[
						'col-start-1 row-start-1 flex items-center gap-2',
						label !== says && 'invisible @max-4xl/tools:hidden',
					]}
				>
					{#if Icon}<Icon />{:else}<StopIcon isRunning={underWay} />{/if}
					<span class="@max-4xl/tools:sr-only">{t(label)}</span>
				</span>
			{/each}
		</span>
	</Button>
	<DropdownMenu.Root>
		<DropdownMenu.Trigger>
			{#snippet child({ props })}
				<Button
					{...props}
					size="icon"
					variant="secondary"
					class="border-l-border w-7 border-l!"
					aria-label={t('read.more')}
					data-read-menu><ChevronDown /></Button
				>
			{/snippet}
		</DropdownMenu.Trigger>
		<DropdownMenu.Content align="end" class="min-w-52">
			{#if hasRegions}
				<DropdownMenu.Item onSelect={() => readPage(page, true)} data-action="read-whole"
					>{t('read.whole')}</DropdownMenu.Item
				>
			{/if}
			{#if hasMore}
				<DropdownMenu.Item
					onSelect={() => readPages(reading.unread(volume.pages))}
					data-action="read-volume">{volumeLabel(volume.pages)}</DropdownMenu.Item
				>
			{/if}
			{#if volume.pages.length > 1 && inArchive > 0}
				<DropdownMenu.Item
					disabled={archiveText.isBringingAll(volume)}
					onSelect={() => void archiveText.bringAll(volume)}
					data-action="archive-text">{t('archive.text.fetch')}</DropdownMenu.Item
				>
			{/if}
			{#if hasRegions || hasMore}<DropdownMenu.Separator />{/if}
			<DropdownMenu.Item onSelect={() => engineDialog.show(page)} data-action="read-otherwise"
				>{t('read.other')}</DropdownMenu.Item
			>
			{#if engine.asked}
				<DropdownMenu.Item onSelect={() => engineDialog.showPrompt(page)} data-action="read-prompt"
					>{t('read.prompt')}</DropdownMenu.Item
				>
			{/if}
		</DropdownMenu.Content>
	</DropdownMenu.Root>
</div>
