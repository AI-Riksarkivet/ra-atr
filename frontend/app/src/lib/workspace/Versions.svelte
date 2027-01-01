<script lang="ts">
	// What has read the text that stands on the page. It opens the list of the page's other texts, to compare it with one
	// of them, or to have one of them there instead.
	import { tick } from 'svelte';
	import { Button } from '@ui-kit/core/button';
	import * as Popover from '@ui-kit/core/popover';
	import { ChevronDown, FileInput, ScanText, Trash2 } from '@lucide/svelte';
	import { amountOf } from '#lib/amounts.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import { edits } from '#lib/library/edits.svelte.ts';
	import { library } from '#lib/library/library.svelte.ts';
	import { asReadOf, isCorrected, textHere } from '#lib/library/versions.ts';
	import { engineDialog } from '#lib/shell/engine-dialog.svelte.ts';
	import { promptInFull, promptInWords, textDate, textName } from '#lib/text-names.ts';
	import { askForText } from '#lib/transcriptions/ask.ts';
	import type { ImageDocument, TextVersion } from '#lib/types.ts';
	import { tip } from '#lib/ui/tips/index.ts';
	import { tellChange } from './change-notice.svelte.ts';
	import { comparing } from './comparing.svelte.ts';
	import { canUseText, useText } from './use-text.ts';

	let { page }: { page: ImageDocument } = $props();

	const versions = $derived(library.versionsOf(page));
	/** What stands on the page now; null where nothing does. */
	const current = $derived(page.groups.length > 0 ? textHere(page) : null);
	const all = $derived(current ? [current, ...versions] : versions);
	const label = $derived(current ? textName(current) : t('versions'));
	const isHeld = $derived(!canUseText(page));
	let open = $state(false);
	let list = $state<HTMLElement>();

	const about = (text: Omit<TextVersion, 'id'>): string =>
		[
			textDate(text),
			amountOf('lines', text.lines),
			text.seen > 0 && amountOf('version.seen', text.seen),
		]
			.filter(Boolean)
			.join(' · ');

	function compare(version: TextVersion): void {
		open = false;
		comparing.with(page, version);
	}

	function use(version: TextVersion): void {
		open = false;
		void useText(page, version);
	}

	async function remove(version: TextVersion): Promise<void> {
		await edits.removeVersion(page, version);
		tellChange(page, t('version.removed', { name: textName(version) }));
		// The button that was pressed is gone.
		await tick();
		list?.focus();
	}
</script>

<Popover.Root bind:open>
	<Popover.Trigger>
		{#snippet child({ props })}
			<Button
				{...props}
				variant="secondary"
				size="sm"
				class="min-w-0 shrink"
				aria-label={current ? `${t('versions.one')}: ${label}` : undefined}
				{...tip(t('versions.what'))}
				data-action="versions"
			>
				<!-- The model that is to read stands in the bar above under the same name: this is whose text is shown. -->
				{#if current}
					<span class="text-muted-foreground font-normal @max-md/text:hidden"
						>{t('versions.one')}:</span
					>
				{/if}
				<span class="truncate">{label}</span>
				{#if versions.length > 0}
					<span class="text-muted-foreground font-normal tabular-nums" data-version-count
						>{current ? `+${versions.length}` : versions.length}</span
					>
				{/if}
				<ChevronDown class="text-muted-foreground -mx-0.5" />
			</Button>
		{/snippet}
	</Popover.Trigger>
	<Popover.Content
		align="start"
		class="flex max-h-(--bits-popover-content-available-height) w-108 max-w-[calc(100vw-1rem)] flex-col overflow-y-auto text-sm"
		aria-label={t('versions')}
		data-versions
	>
		<ul
			class="divide-border flex flex-col divide-y outline-none"
			aria-label={t('versions')}
			tabindex="-1"
			bind:this={list}
		>
			{#if current}
				<li class="flex items-center gap-3 py-2.5 pr-3 pl-4 has-[details[open]]:items-start">
					{@render name(current)}
					<span class="text-muted-foreground shrink-0 text-xs">{t('version.current')}</span>
					{#if isCorrected(page)}
						<Button
							variant="secondary"
							size="xs"
							{...tip(t('version.compare.read'))}
							data-version-action="compare-read"
							onclick={() => compare(asReadOf(current))}>{t('version.compare')}</Button
						>
					{/if}
				</li>
			{/if}
			{#each versions as version (version.id)}
				<li
					class="flex items-center gap-1 py-2.5 pr-2 pl-4 has-[details[open]]:items-start"
					data-version={version.id}
				>
					{@render name(version)}
					{#if current}
						<Button
							variant="secondary"
							size="xs"
							class="ml-2"
							aria-label="{t('version.compare')}: {textName(version)}"
							data-version-action="compare"
							onclick={() => compare(version)}>{t('version.compare')}</Button
						>
					{/if}
					<Button
						variant="secondary"
						size="xs"
						disabled={isHeld}
						aria-label="{t('version.use')}: {textName(version)}"
						{...tip(t('version.use.what'))}
						data-version-action="use"
						onclick={() => use(version)}>{t('version.use')}</Button
					>
					<Button
						variant="ghost"
						size="icon-xs"
						disabled={isHeld}
						aria-label="{t('version.remove')}: {textName(version)}"
						data-version-action="remove"
						onclick={() => remove(version)}><Trash2 /></Button
					>
				</li>
			{/each}
		</ul>
		<div class="border-border flex flex-col items-start gap-1.5 border-t px-2 py-2">
			{#if versions.length === 0}
				<p class="text-muted-foreground px-2 pt-0.5 text-xs text-pretty">{t('versions.how')}</p>
			{/if}
			{#if !page.imageError}
				<Button
					variant="secondary"
					size="sm"
					data-action="read-otherwise"
					onclick={() => {
						open = false;
						engineDialog.show(page);
					}}><ScanText data-icon="inline-start" />{t('read.other')}</Button
				>
			{/if}
			<Button
				variant="secondary"
				size="sm"
				data-action="import"
				onclick={() => {
					open = false;
					void askForText(page);
				}}><FileInput data-icon="inline-start" />{t('import.page')}</Button
			>
		</div>
	</Popover.Content>
</Popover.Root>

{#snippet name(text: Omit<TextVersion, 'id'>)}
	{const asked = $derived(promptInWords(text, all))}
	{const whole = $derived(promptInFull(text))}
	<div class="flex min-w-0 flex-1 flex-col gap-0.5">
		<span class="truncate font-medium">{textName(text)}</span>
		<span class="text-muted-foreground text-xs tabular-nums">{about(text)}</span>
		{#if whole}
			<!-- Who has tried several prompts wants the best one again, as it was. -->
			<details class="text-muted-foreground text-xs" data-version-prompt>
				<summary
					class="hover:text-foreground focus-visible:ring-ring cursor-pointer rounded-sm wrap-anywhere outline-none focus-visible:ring-2"
					>{t('prompt')}: {asked}</summary
				>
				<p
					class="text-foreground bg-muted/50 mt-1.5 max-h-48 overflow-y-auto p-2 font-mono wrap-anywhere whitespace-pre-wrap select-text"
				>
					{whole}
				</p>
			</details>
		{:else if asked}
			<span class="text-muted-foreground text-xs wrap-anywhere" data-version-prompt
				>{t('prompt')}: {asked}</span
			>
		{/if}
	</div>
{/snippet}
