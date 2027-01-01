<script lang="ts">
	// A page as it comes into a file: its text where the file is text, or else as Word or Excel shows it.
	import { Button } from '@ui-kit/core/button';
	import * as Tabs from '@ui-kit/core/tabs';
	import { cn } from '@ui-kit/core/utils';
	import { Copy } from '@lucide/svelte';
	import {
		outlinePage,
		previewPage,
		type DocumentPart,
		type FormatId,
		type Sheet,
	} from '@ra-atr/document';
	import { copy } from '#lib/clipboard.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import type { ImageDocument } from '#lib/types.ts';
	import PreviewPicture from './PreviewPicture.svelte';

	let {
		page,
		format,
		together,
		wholeWords,
		pictures,
	}: {
		page: ImageDocument;
		format: FormatId;
		/** What the pages are called together, where they go into one file. */
		together?: string;
		/** Words that are cut over two lines are asked for in one piece. */
		wholeWords: boolean;
		/** The pictures of the page come with it. */
		pictures: boolean;
	} = $props();

	/** So many letters of a text are shown, and so many rows of a sheet. */
	const LETTERS = 4000;
	const ROWS = 60;

	const options = $derived({ joined: together, wholeWords, pictures });
	const text = $derived(previewPage(page, format, undefined, options));
	const outline = $derived(outlinePage(page, format, options));

	const sheets = $derived(outline && 'sheets' in outline ? outline.sheets : []);
	let picked = $state('');
	const sheet = $derived(sheets.find(({ name }) => name === picked) ?? sheets[0]);

	const HEADINGS = {
		1: 'mb-2 text-lg font-bold',
		2: 'mt-3 mb-2 text-base font-bold',
		3: 'mt-3 mb-1.5 text-sm font-bold',
	};
	const STYLES = {
		ListParagraph: 'mb-1 pl-4 -indent-4',
		Caption: 'mb-2 italic',
		Small: 'mb-2 text-xs',
		Code: 'mb-2 font-mono text-xs',
	};

	const frame =
		'focus-visible:ring-ring absolute inset-0 overflow-auto outline-none focus-visible:ring-2 focus-visible:ring-inset';
</script>

{#snippet written(parts: readonly DocumentPart[])}
	<!-- As wide as its widest table: such a sheet lies on its side in Word. -->
	<div class="w-fit min-w-full p-4">
		<div
			class="bg-card min-h-80 border px-9 py-8 text-sm leading-6 shadow-xs"
			style:font-family="'Times New Roman', serif"
		>
			{#each parts as part, i (i)}
				{#if part.kind === 'heading'}
					<p class={HEADINGS[part.level]}>{part.text}</p>
				{:else if part.kind === 'text'}
					<p class={cn('whitespace-pre-wrap', part.style ? STYLES[part.style] : 'mb-2')}>
						{part.lines.join('\n')}
					</p>
				{:else if part.kind === 'picture'}
					<PreviewPicture {page} {part} />
				{:else}
					<table class="mt-1 mb-4 text-xs leading-4">
						<tbody>
							{#each part.rows as row, r (r)}
								<tr>
									{#each row as cell, c (c)}
										<td class="border-border-strong h-5 border px-1.5 py-0.5 align-top">{cell}</td>
									{/each}
								</tr>
							{/each}
						</tbody>
					</table>
				{/if}
			{/each}
		</div>
	</div>
{/snippet}

{#snippet grid({ rows, hasHead, shares }: Sheet)}
	<table class="bg-card text-xs leading-4">
		<tbody>
			{#each rows.slice(0, ROWS) as row, r (r)}
				<tr class={cn(hasHead && r === 0 && 'bg-muted font-bold')}>
					{#each row as value, c (c)}
						<td
							class={cn(
								'max-w-72 truncate border-r border-b px-2 py-1',
								typeof value === 'number' && 'text-right tabular-nums',
							)}
							>{typeof value === 'number' && c === shares
								? `${Math.round(100 * value)}%`
								: value}</td
						>
					{/each}
				</tr>
			{/each}
		</tbody>
	</table>
	{#if rows.length > ROWS}<p class="px-2 py-1 text-xs">…</p>{/if}
{/snippet}

<div
	class="bg-background relative flex min-h-64 min-w-0 flex-1 flex-col overflow-hidden rounded-md border"
	data-export-preview
>
	{#if sheet}
		<Tabs.Root
			bind:value={() => sheet.name, (name) => (picked = name)}
			size="sm"
			class="flex-1 gap-0"
		>
			<Tabs.List class="min-w-full px-3" aria-label={t('export.sheets')}>
				{#each sheets as { name } (name)}
					<Tabs.Trigger value={name}>{name}</Tabs.Trigger>
				{/each}
			</Tabs.List>
			<div class="relative flex-1">
				{#key sheet.name}
					<Tabs.Content value={sheet.name} class={frame}>{@render grid(sheet)}</Tabs.Content>
				{/key}
			</div>
		</Tabs.Root>
	{:else if text !== null || outline}
		{#if text !== null}
			<Button
				variant="ghost"
				size="icon-sm"
				class="absolute top-1.5 right-1.5 z-1"
				aria-label={t('export.copy')}
				onclick={() => copy({ text })}><Copy /></Button
			>
		{/if}
		<!-- svelte-ignore a11y_no_noninteractive_tabindex (it is scrolled with the arrow keys) -->
		<div class={frame} tabindex="0" role="region" aria-label={t('export.preview')}>
			{#if text !== null}
				<pre
          class="p-3 pr-10 font-mono text-xs leading-5 wrap-anywhere whitespace-pre-wrap">{text.slice(
						0,
						LETTERS,
					)}{text.length > LETTERS ? '\n…' : ''}</pre>
			{:else if outline && 'parts' in outline}
				{@render written(outline.parts)}
			{/if}
		</div>
	{:else}
		<p class="text-muted-foreground m-auto max-w-sm p-6 text-center text-sm">{t('export.pdf')}</p>
	{/if}
</div>
