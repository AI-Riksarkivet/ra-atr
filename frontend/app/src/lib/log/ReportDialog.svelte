<script lang="ts">
	// A problem written down for whoever looks into it. All that goes along is on show before it leaves the computer, which
	// it only does when the person sends it.
	import { isTauri } from '@tauri-apps/api/core';
	import { Button } from '@ui-kit/core/button';
	import { Dialog } from '@ui-kit/core/dialog';
	import { Switch } from '@ui-kit/core/switch';
	import { Textarea } from '@ui-kit/core/textarea';
	import { Copy, ExternalLink } from '@lucide/svelte';
	import { copy } from '#lib/clipboard.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import { NEW_ISSUE } from '#lib/version.ts';
	import { aboutHere, type Here } from './here.ts';
	import { log } from './log.svelte.ts';
	import { reportDialog } from './report-dialog.svelte.ts';
	import { issueAddress, logText, reportText, titleOf } from './report.ts';
	import { faultSeen } from './tell-fault.ts';

	/**
	 * So long an address GitHub takes: some 6,000 letters by trial, then it answers with an error. Windows hands a program no
	 * more than 2,000 on to the browser.
	 */
	const MOST = isTauri() && /Windows/.test(navigator.userAgent) ? 2000 : 6000;

	let said = $state('');
	let hasLog = $state(true);
	let here = $state.raw<Here>([]);

	$effect(() => {
		if (!reportDialog.open) return;
		faultSeen();
		void aboutHere().then((about) => (here = about));
	});

	const report = $derived({ said, here, log: hasLog ? logText(log.visits) : '' });
	const issue = $derived(issueAddress(NEW_ISSUE, titleOf(said, log.visits), report, MOST));
	const id = $props.id();
</script>

<Dialog.Root bind:open={reportDialog.open}>
	<Dialog.Content
		class="flex max-h-[90svh] max-w-xl flex-col gap-0 overflow-hidden p-0"
		data-report
	>
		<div class="flex min-h-0 flex-col gap-5 overflow-y-auto p-7">
			<Dialog.Title>{t('report.title')}</Dialog.Title>
			<div class="flex flex-col gap-1.5">
				<label for="{id}-said" class="text-sm">{t('report.said')}</label>
				<Textarea
					id="{id}-said"
					bind:value={said}
					placeholder={t('report.said.hint')}
					class="min-h-24"
				/>
			</div>
			<div class="flex flex-col gap-2">
				<h3 class="text-sm">{t('report.along')}</h3>
				<p class="text-muted-foreground text-xs text-pretty">{t('report.about')}</p>
				<dl
					class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-xs"
					lang="en"
					data-report-here
				>
					{#each here as [what, how] (what)}
						<dt class="text-muted-foreground">{what}</dt>
						<dd class="wrap-anywhere">{how}</dd>
					{/each}
				</dl>
			</div>
			<div class="flex flex-col gap-2">
				<label class="flex items-center justify-between gap-3 text-sm">
					<span id="{id}-log">{t('log.title')}</span><Switch bind:checked={hasLog} />
				</label>
				{#if hasLog}
					<!-- svelte-ignore a11y_no_noninteractive_tabindex (a long text is scrolled with the arrow keys) -->
					<pre
						class="border-border bg-muted/40 focus-visible:ring-ring max-h-56 overflow-y-auto rounded-md border p-3 font-mono text-xs whitespace-pre-wrap wrap-anywhere outline-none focus-visible:ring-2"
						role="region"
						aria-labelledby="{id}-log"
						tabindex="0"
						lang="en"
						data-report-log>{report.log}</pre>
				{/if}
			</div>
		</div>
		<div class="border-border flex flex-col gap-3 border-t px-7 py-4">
			<p class="text-muted-foreground text-xs text-pretty">
				{t('report.public')}
				{#if !issue.isWhole}{t('report.cut')}{/if}
			</p>
			<div class="flex flex-wrap justify-end gap-2">
				<Button
					variant="secondary"
					onclick={() => copy({ text: reportText(report) })}
					data-action="copy-report"><Copy data-icon="inline-start" />{t('copy')}</Button
				>
				<Button
					href={issue.address}
					target="_blank"
					rel="external noreferrer"
					data-action="open-issue"
				>
					{t('report.open')}<ExternalLink data-icon="inline-end" /><span class="sr-only"
						>{t('opensNewTab')}</span
					>
				</Button>
			</div>
		</div>
	</Dialog.Content>
</Dialog.Root>
