<script lang="ts">
	// The log: what went wrong, or all that the app has done, the last thing first. What stands in it is English in either
	// language, for whoever is asked for help.
	import * as Alert from '@ui-kit/core/alert';
	import { Button } from '@ui-kit/core/button';
	import * as Sheet from '@ui-kit/core/sheet';
	import { StatusMark, type StatusMarkTone } from '@ui-kit/core/status-mark';
	import * as ToggleGroup from '@ui-kit/core/toggle-group';
	import { Copy, X } from '@lucide/svelte';
	import { copy } from '#lib/clipboard.ts';
	import { getLocale, t } from '#lib/i18n.svelte.ts';
	import Sharing from '#lib/telemetry/Sharing.svelte';
	import { telemetry } from '#lib/telemetry/telemetry.svelte.ts';
	import { logSheet } from './log-sheet.svelte.ts';
	import { log } from './log.svelte.ts';
	import type { Level } from './note.ts';
	import { reportDialog } from './report-dialog.svelte.ts';
	import { detailsOf, logText } from './report.ts';
	import { faultSeen } from './tell-fault.ts';

	const TONES: Readonly<Record<Level, StatusMarkTone>> = {
		info: 'neutral',
		warning: 'warning',
		error: 'destructive',
	};

	$effect(() => {
		if (logSheet.open) faultSeen();
	});

	let show = $state<'faults' | 'all'>('faults');
	let list = $state<HTMLElement>();

	const visits = $derived(
		log.visits
			.map((visit) => ({
				...visit,
				notes: visit.notes.filter(({ level }) => show === 'all' || level !== 'info').toReversed(),
			}))
			.filter(({ notes, brokeOff }) => notes.length > 0 || brokeOff),
	);
	const isEmpty = $derived(log.visits.every(({ notes }) => notes.length === 0));

	const timeOf = (at: number) =>
		new Date(at).toLocaleTimeString(getLocale(), { timeStyle: 'medium' });
	const dayOf = (at: number) =>
		new Date(at).toLocaleString(getLocale(), { dateStyle: 'medium', timeStyle: 'short' });
</script>

<Sheet.Root bind:open={logSheet.open}>
	<Sheet.Content
		showCloseButton={false}
		class="gap-0 data-[side=right]:sm:max-w-lg"
		onOpenAutoFocus={(e) => {
			// To the list, which the arrow keys then scroll.
			e.preventDefault();
			list?.focus();
		}}
		data-log
	>
		<Sheet.Header class="flex-row items-start justify-between gap-3 pb-3">
			<div class="flex flex-col gap-1">
				<Sheet.Title class="text-lg">{t('log.title')}</Sheet.Title>
				<Sheet.Description class="text-xs text-pretty"
					>{t(telemetry.isOn ? 'log.about.shared' : 'log.about')}</Sheet.Description
				>
			</div>
			<Button
				variant="ghost"
				size="icon-sm"
				aria-label={t('close')}
				onclick={() => (logSheet.open = false)}><X /></Button
			>
		</Sheet.Header>
		{#if telemetry.to}<div class="px-4 pb-4"><Sharing to={telemetry.to} /></div>{/if}
		<div class="px-4 pb-3">
			<ToggleGroup.Root bind:value={show} label={t('log.show')} size="sm">
				<ToggleGroup.Item value="faults">{t('log.faults')}</ToggleGroup.Item>
				<ToggleGroup.Item value="all">{t('log.all')}</ToggleGroup.Item>
			</ToggleGroup.Root>
		</div>
		<!-- svelte-ignore a11y_no_noninteractive_tabindex (a long list is scrolled with the arrow keys) -->
		<div
			bind:this={list}
			class="border-border focus-visible:ring-ring flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto border-t px-4 py-4 outline-none focus-visible:ring-2 focus-visible:ring-inset"
			role="region"
			aria-label={t('log.title')}
			tabindex="0"
		>
			{#each visits as { id, from, notes, brokeOff } (id)}
				<section class="flex flex-col gap-2">
					<h3 class="text-muted-foreground text-xs">{t('log.visit', { at: dayOf(from) })}</h3>
					{#if brokeOff}
						<Alert.Root variant="warning" size="sm">
							<Alert.Title>{t('broke.here')}</Alert.Title>
							<Alert.Description
								>{t(`broke.${brokeOff.what}`, { engine: brokeOff.engine })}</Alert.Description
							>
						</Alert.Root>
					{/if}
					<ol class="flex flex-col" lang="en">
						{#each notes as note, i (i)}
							{const details = $derived(detailsOf(note))}
							<li
								class="border-border/60 grid grid-cols-[auto_auto_minmax(0,1fr)] items-baseline gap-x-2.5 border-b py-2 text-sm last:border-b-0"
								data-note={note.level}
							>
								<StatusMark
									tone={TONES[note.level]}
									label={note.level === 'info' ? undefined : t(`log.${note.level}`)}
									class="translate-y-[-1px]"
								/>
								<time
									class="text-muted-foreground text-xs tabular-nums"
									datetime={new Date(note.at).toISOString()}>{timeOf(note.at)}</time
								>
								<div class="flex min-w-0 flex-col gap-0.5">
									<p class="wrap-anywhere">
										{note.what}
										{#if note.times}<span class="text-muted-foreground tabular-nums"
												>× {note.times}</span
											>{/if}
									</p>
									{#if details}<p class="text-muted-foreground text-xs wrap-anywhere">
											{details}
										</p>{/if}
									{#if note.fault}
										<p class="font-mono text-xs wrap-anywhere">
											{note.fault.type}: {note.fault.message}
										</p>
										{#if note.fault.stack}
											<details class="text-xs">
												<summary
													class="text-muted-foreground hover:text-foreground focus-visible:ring-ring w-fit cursor-pointer rounded-sm outline-none focus-visible:ring-2"
													lang={getLocale()}>{t('trouble.detail')}</summary
												>
												<pre class="pt-1 font-mono whitespace-pre-wrap wrap-anywhere">{note.fault
														.stack}</pre>
											</details>
										{/if}
									{/if}
								</div>
							</li>
						{/each}
					</ol>
				</section>
			{:else}
				<p class="text-muted-foreground text-sm">{t('log.none')}</p>
			{/each}
		</div>
		<Sheet.Footer class="border-border flex-row flex-wrap items-center border-t">
			<Button
				variant="secondary"
				class="mr-auto"
				disabled={isEmpty}
				onclick={() => log.clear()}
				data-action="clear-log">{t('log.clear')}</Button
			>
			<Button
				variant="secondary"
				disabled={isEmpty}
				onclick={() => copy({ text: logText(log.visits) })}
				data-action="copy-log"><Copy data-icon="inline-start" />{t('copy')}</Button
			>
			<Button
				onclick={() => {
					logSheet.open = false;
					reportDialog.open = true;
				}}
				data-action="report">{t('report.title')}</Button
			>
		</Sheet.Footer>
	</Sheet.Content>
</Sheet.Root>
