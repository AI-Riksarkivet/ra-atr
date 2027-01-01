<script lang="ts">
	// Where a person finds help: how to do something, what the app has done, whom to tell when it goes wrong, and which
	// version of the app this is.
	import { updated } from '$app/state';
	import * as DropdownMenu from '@ui-kit/core/dropdown-menu';
	import { Button } from '@ui-kit/core/button';
	import { Kbd } from '@ui-kit/core/kbd';
	import {
		BookOpen,
		CircleQuestionMark,
		Command,
		Compass,
		Download,
		ExternalLink,
		Keyboard,
		MessageSquareWarning,
		RefreshCw,
		ScrollText,
	} from '@lucide/svelte';
	import { amountOf } from '#lib/amounts.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import { printed } from '@ra-atr/page-viewer/light';
	import { EVERYWHERE } from '#lib/keys.ts';
	import { logSheet } from '#lib/log/log-sheet.svelte.ts';
	import { log } from '#lib/log/log.svelte.ts';
	import { reportDialog } from '#lib/log/report-dialog.svelte.ts';
	import { tour } from '#lib/tour/tour.svelte.ts';
	import { GUIDE, versionText } from '#lib/version.ts';
	import { goTo } from './go-to.svelte.ts';
	import { keySheet } from './key-sheet.svelte.ts';
	import { newer, pageOf } from './newer.svelte.ts';
</script>

<DropdownMenu.Root>
	<DropdownMenu.Trigger>
		{#snippet child({ props })}
			<Button {...props} variant="ghost" size="icon" aria-label={t('help')} data-help>
				<CircleQuestionMark />
			</Button>
		{/snippet}
	</DropdownMenu.Trigger>
	<DropdownMenu.Content class="min-w-64" side="bottom" align="end" sideOffset={6}>
		<DropdownMenu.Item onSelect={() => void tour.begin()} data-action="tour">
			<Compass aria-hidden="true" />{t('tour.begin')}
		</DropdownMenu.Item>
		<DropdownMenu.Item data-action="guide">
			{#snippet child({ props })}
				<a {...props} href={GUIDE} target="_blank" rel="external noreferrer">
					<BookOpen aria-hidden="true" />{t('help.guide')}<ExternalLink
						class="text-muted-foreground ml-auto"
						aria-hidden="true"
					/><span class="sr-only">{t('opensNewTab')}</span>
				</a>
			{/snippet}
		</DropdownMenu.Item>
		<DropdownMenu.Item onSelect={() => void goTo.show()} data-action="go-to">
			<Command aria-hidden="true" />{t('goto.title')}…<Kbd class="ml-auto"
				>{printed(EVERYWHERE.goTo)[0]?.join('+')}</Kbd
			>
		</DropdownMenu.Item>
		<DropdownMenu.Item onSelect={() => (keySheet.open = true)} data-action="keys">
			<Keyboard aria-hidden="true" />{t('keys.title')}<Kbd class="ml-auto"
				>{EVERYWHERE.sheet.press[0]}</Kbd
			>
		</DropdownMenu.Item>
		<DropdownMenu.Separator />
		<DropdownMenu.Item onSelect={() => (logSheet.open = true)} data-action="log">
			<ScrollText aria-hidden="true" />{t('log.title')}
			{#if log.troubles > 0}
				<span class="text-muted-foreground ml-auto text-xs tabular-nums"
					>{amountOf('log.troubles', log.troubles)}</span
				>
			{/if}
		</DropdownMenu.Item>
		<DropdownMenu.Item onSelect={() => (reportDialog.open = true)} data-action="report">
			<MessageSquareWarning aria-hidden="true" />{t('report.title')}…
		</DropdownMenu.Item>
		<DropdownMenu.Separator />
		{#if updated.current}
			<DropdownMenu.Item onSelect={() => location.reload()} data-action="load-newer">
				<RefreshCw aria-hidden="true" />{t('newer.load')}
			</DropdownMenu.Item>
		{/if}
		{#if newer.version}
			{const href = $derived(pageOf(newer.version))}
			<DropdownMenu.Item data-action="get-newer">
				{#snippet child({ props })}
					<a {...props} {href} target="_blank" rel="external noreferrer">
						<Download aria-hidden="true" />{t('newer.get', {
							version: newer.version!,
						})}<ExternalLink class="text-muted-foreground ml-auto" aria-hidden="true" /><span class="sr-only"
							>{t('opensNewTab')}</span
						>
					</a>
				{/snippet}
			</DropdownMenu.Item>
		{/if}
		<p class="text-muted-foreground px-2 py-1.5 text-xs tabular-nums" data-version>
			{t('app.title')}
			{versionText}
		</p>
	</DropdownMenu.Content>
</DropdownMenu.Root>
