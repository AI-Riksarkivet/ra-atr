<script lang="ts">
	// In the place of the text, on a page that has none yet: the way to it, and how far that is.
	import * as Alert from '@ui-kit/core/alert';
	import { Button } from '@ui-kit/core/button';
	import * as Empty from '@ui-kit/core/empty';
	import { Progress } from '@ui-kit/core/progress';
	import { Spinner } from '@ui-kit/core/spinner';
	import { FileInput, ScanText } from '@lucide/svelte';
	import { amountOf } from '#lib/amounts.ts';
	import { engine } from '#lib/engine/engine.svelte.ts';
	import { isLeftOut } from '#lib/engine/outcome.svelte.ts';
	import { foundNothing } from '#lib/engine/page-status.ts';
	import { reading } from '#lib/engine/reading.svelte.ts';
	import { inWords } from '#lib/engine/time-left.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import { library, type Volume } from '#lib/library/library.svelte.ts';
	import { engineDialog } from '#lib/shell/engine-dialog.svelte.ts';
	import { archiveText } from '#lib/transcriptions/archive-text.svelte.ts';
	import { askForText } from '#lib/transcriptions/ask.ts';
	import type { ImageDocument } from '#lib/types.ts';
	import type { Note } from './read-notes.ts';
	import ReadNotes from './ReadNotes.svelte';
	import { downloadFirst, readPages, volumeLabel } from './read.ts';
	import Versions from './Versions.svelte';

	let {
		volume,
		page,
		notes,
	}: {
		volume: Volume;
		page: ImageDocument;
		/** What there is to say of its reading. */
		notes: readonly Note[];
	} = $props();

	const status = $derived(reading.statusOf(page));
	/** They stand in the way of a text, or on the way to it. */
	const inTheWay = $derived(
		notes.filter(({ kind }) => ['engine', 'pictures', 'failed'].includes(kind)),
	);
	const ahead = $derived(reading.ahead(page));
	const unread = $derived(reading.unread(volume.pages).length);
	const size = $derived(downloadFirst());
	const takenIn = $derived(reading.takenIn(page));
	const inArchive = $derived(archiveText.stateOf(page));
	const begins = $derived(takenIn && inWords(takenIn.left));
</script>

{#snippet elsewhere()}
	<Button variant="secondary" size="sm" onclick={() => engineDialog.show(page)}
		>{t('read.other')}</Button
	>
{/snippet}

<!-- Its text was taken from it, and there are others. -->
{#snippet versions()}
	{#if library.versionsOf(page).length > 0}<Versions {page} />{/if}
{/snippet}

{#if inTheWay.length > 0}
	<div class="flex min-h-full items-center justify-center px-4 py-6">
		<div class="flex w-full max-w-md flex-col gap-3"><ReadNotes {page} notes={inTheWay} /></div>
	</div>
{:else if status === 'reading'}
	<Empty.Root size="sm" class="min-h-full">
		<Empty.Header>
			<Empty.Media><Spinner size="lg" label="" aria-hidden="true" /></Empty.Media>
			<Empty.Title data-reader-step>{reading.stepOf(page)}</Empty.Title>
			<Empty.Description
				>{begins
					? t('text.reading.in', { time: begins })
					: t('text.reading.how')}</Empty.Description
			>
			<!-- Its place is kept, so that nothing moves when it comes and goes. -->
			<div class="mt-2 h-1.5 w-48">
				{#if takenIn}
					<Progress value={100 * takenIn.share} segments={24} aria-label={reading.stepOf(page)} />
				{/if}
			</div>
		</Empty.Header>
	</Empty.Root>
{:else if status === 'waiting'}
	<Empty.Root size="sm" class="min-h-full" data-read-status="waiting">
		<Empty.Header>
			<Empty.Title>{t('text.waiting')}</Empty.Title>
			{#if ahead > 0}<Empty.Description>{amountOf('read.before', ahead)}</Empty.Description>{/if}
		</Empty.Header>
		{#if ahead > 1}
			<Empty.Content>
				<Button
					variant="secondary"
					size="sm"
					onclick={() => reading.readPage(page)}
					data-action="read-next">{t('read.next')}</Button
				>
			</Empty.Content>
		{/if}
	</Empty.Root>
{:else if inArchive === 'coming'}
	<Empty.Root size="sm" class="min-h-full" data-archive-text="coming">
		<Empty.Header>
			<Empty.Media><Spinner size="lg" label="" aria-hidden="true" /></Empty.Media>
			<Empty.Title>{t('archive.text.coming')}</Empty.Title>
		</Empty.Header>
	</Empty.Root>
{:else if foundNothing(page)}
	<Empty.Root size="sm" class="min-h-full" data-read-status="nothing">
		<Empty.Header>
			<Empty.Title>{t('text.nothing')}</Empty.Title>
			<Empty.Description>{t('text.nothing.how')}</Empty.Description>
		</Empty.Header>
		<Empty.Content>{@render elsewhere()}{@render versions()}</Empty.Content>
	</Empty.Root>
{:else}
	<Empty.Root class="min-h-full">
		<Empty.Header>
			<Empty.Media variant="icon"><ScanText /></Empty.Media>
			<Empty.Title
				>{t(
					status === 'cover' ? 'text.cover' : status === 'empty' ? 'text.empty' : 'text.none',
				)}</Empty.Title
			>
			{#if !page.imageError}
				<Empty.Description
					>{t(isLeftOut(status) ? 'text.cover.how' : 'text.none.how')}</Empty.Description
				>
			{/if}
		</Empty.Header>
		{#if !page.imageError}
			<Empty.Content>
				{#if inArchive === 'away'}
					<Alert.Root variant="warning" size="sm" data-archive-text="away">
						<Alert.Description class="gap-2">
							{t('archive.not.texts')}
							<Button
								size="xs"
								variant="secondary"
								class="self-start"
								onclick={() => void archiveText.bring(page)}>{t('tryAgain')}</Button
							>
						</Alert.Description>
					</Alert.Root>
				{/if}
				<!-- It says that there is a download, and nothing can give way: there is nothing more to ask. -->
				<Button onclick={() => reading.readPage(page)} data-action="transcribe">
					<ScanText data-icon="inline-start" />{size
						? t('read.download', { size })
						: t('read.page')}
				</Button>
				{#if unread > 1}
					<Button
						variant="secondary"
						onclick={() => readPages(reading.unread(volume.pages))}
						data-action="read-volume">{volumeLabel(volume.pages)}</Button
					>
				{/if}
				<p
					class="text-muted-foreground flex flex-wrap items-center justify-center gap-x-1.5 text-xs"
				>
					{t('reads.with')}
					<span class="text-foreground">{engine.name}</span>
					<Button variant="link" size="xs" class="px-1" onclick={() => engineDialog.show()}
						>{t('reads.change')}</Button
					>
				</p>
				{#if library.versionsOf(page).length > 0}
					<Versions {page} />
				{:else}
					<Button
						variant="secondary"
						size="sm"
						onclick={() => void askForText(page)}
						data-action="import"><FileInput data-icon="inline-start" />{t('import.page')}</Button
					>
				{/if}
			</Empty.Content>
		{/if}
	</Empty.Root>
{/if}
