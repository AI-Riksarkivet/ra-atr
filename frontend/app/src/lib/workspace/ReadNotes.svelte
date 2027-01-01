<script lang="ts">
	// What there is to say of a page's reading (`read-notes.ts`), each with what can be done about it.
	import * as Alert from '@ui-kit/core/alert';
	import { Button } from '@ui-kit/core/button';
	import { amountOf } from '#lib/amounts.ts';
	import AwayNote from '#lib/engine/AwayNote.svelte';
	import EngineState from '#lib/engine/EngineState.svelte';
	import FailureNote from '#lib/engine/FailureNote.svelte';
	import { reading } from '#lib/engine/reading.svelte.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import { edits } from '#lib/library/edits.svelte.ts';
	import { ownWords } from '#lib/library/own-words.svelte.ts';
	import type { ImageDocument, PageRead } from '#lib/types.ts';
	import { tip } from '#lib/ui/tips/index.ts';
	import type { Note } from './read-notes.ts';
	import {
		canGiveRegions,
		readByRegions,
		readLine,
		readPage,
		readRegion,
		readSmaller,
	} from './read.ts';

	let { page, notes }: { page: ImageDocument; notes: readonly Note[] } = $props();

	const ahead = $derived(reading.ahead(page));

	/** Once more what failed: the page, a region of it, or a line. */
	function tryAgain(read?: PageRead): void {
		const last = reading.lastRegion(page);
		const region = read ? !read.whole && read.rect : last?.rect;
		if (last?.line) void readLine(page, last.line);
		else void (region ? readRegion(page, { ...region }, (read ?? last)?.asTable) : readPage(page));
	}
</script>

{#each notes as note, i (i)}
	{#if note.kind === 'engine'}
		{const failed = $derived(notes.some(({ kind }) => kind === 'failed' || kind === 'setback'))}
		<EngineState apart onretry={failed || page.failure ? () => tryAgain() : undefined} />
	{:else if note.kind === 'pictures'}
		<AwayNote apart pictures />
	{:else if note.kind === 'waiting'}
		<p class="text-muted-foreground text-xs" data-read-status="waiting">
			{t('text.waiting')}. {ahead > 0 ? amountOf('read.before', ahead) : ''}
		</p>
	{:else if note.kind === 'failed'}
		{const { read, failure, kept } = $derived(note)}
		{const lead = $derived(kept ? t('setback.failed') : undefined)}
		{#if read?.fitSide}
			<FailureNote title={t('reader.status.tooLarge')} failure={{ detail: '' }} {lead}>
				<Button size="xs" variant="secondary" onclick={() => void readSmaller(page, read)}
					>{t('reader.status.readScaled')} · {read.fitSide} px</Button
				>
			</FailureNote>
		{:else if failure}
			<FailureNote {failure} {lead} onretry={() => tryAgain(read)} elsewhere />
		{/if}
	{:else if note.kind === 'setback'}
		<Alert.Root size="sm" data-read-status="setback">
			<Alert.Description class="gap-2">
				{t(`setback.${note.why}`)}
				{#if note.why === 'corrected'}
					<Button
						size="xs"
						variant="secondary"
						class="self-start"
						onclick={() => tryAgain()}
						data-action="read-corrected">{t('read.again')}</Button
					>
				{/if}
			</Alert.Description>
		</Alert.Root>
	{:else if note.kind === 'listed'}
		<div class="flex flex-wrap items-center gap-2" data-read-status="listed">
			<p class="text-muted-foreground text-xs">{amountOf('own.on', note.lines)}</p>
			<Button
				size="xs"
				variant="secondary"
				onclick={() => edits.takeListedBack(page)}
				data-action="own-words-undo">{t('own.back')}</Button
			>
			<Button
				size="xs"
				variant="secondary"
				onclick={() => (ownWords.isOpen = true)}
				data-action="own-words">{t('own.see')}</Button
			>
		</div>
	{:else if note.kind === 'gained'}
		<p class="text-muted-foreground text-xs text-pretty" data-read-status="gained">
			{amountOf('read.gained', note.words)}
		</p>
	{:else if note.kind === 'scaled'}
		<p class="text-muted-foreground text-xs" data-read-status="scaled">
			{t('reader.status.scaled', { n: note.side })}
		</p>
	{:else if note.kind === 'astray'}
		<Alert.Root variant="warning" size="sm" data-read-status="astray">
			<Alert.Description>{t('reader.status.astray')}</Alert.Description>
		</Alert.Root>
	{:else if note.kind === 'placeless'}
		<div class="flex flex-col items-start gap-2" data-read-status="placeless">
			<p class="text-muted-foreground text-xs text-pretty">{t('reader.status.placeless')}</p>
			{#if !note.wasAsked && canGiveRegions()}
				<Button
					size="xs"
					variant="secondary"
					disabled={reading.busy}
					{...tip(t('regions.about'))}
					onclick={() => void readByRegions(page)}
					data-action="read-regions">{t('read.regions')}</Button
				>
			{/if}
		</div>
	{:else}
		<Alert.Root variant="warning" size="sm" data-read-status={note.kind}>
			<Alert.Description>{t(`reader.status.${note.kind}`)}</Alert.Description>
		</Alert.Root>
	{/if}
{/each}
