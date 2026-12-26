<script lang="ts">
	// Something went wrong: what, and what to do about it. In plain words where the app has them, and then the program's
	// own are behind a fold.
	import type { Snippet } from 'svelte';
	import * as Alert from '@ui-kit/core/alert';
	import { Button } from '@ui-kit/core/button';
	import { t } from '#lib/i18n.svelte.ts';
	import { reportDialog } from '#lib/log/report-dialog.svelte.ts';
	import { engineDialog } from '#lib/shell/engine-dialog.svelte.ts';
	import type { Failure } from './failure.ts';
	import OwnWindow from './OwnWindow.svelte';

	let {
		title = t('reader.status.error'),
		failure,
		lead,
		onretry,
		elsewhere = false,
		children,
	}: {
		/** What to call it where the app does not know what it is. */
		title?: string;
		failure: Failure;
		/** What to say before that. */
		lead?: string;
		onretry?: () => void;
		/** Offer the choice of what reads, where it does not stand beside this. */
		elsewhere?: boolean;
		/** Another way out, in place of trying again. */
		children?: Snippet;
	} = $props();

	const { trouble, detail } = $derived(failure);
	/** Nothing comes of it where there is no graphics card. */
	const mayRetry = $derived(onretry && trouble !== 'graphics');
	/** The app's own fault, or a model's, for all that is known: and there is no other way out of it. */
	const mayReport = $derived(
		!children && (!trouble || trouble === 'broken' || trouble === 'unfit'),
	);
	const { origin, protocol } = location;
	/** For whoever can do something about it that is not done here. */
	const technical = $derived(
		[
			trouble === 'closed' || trouble === 'unreachable' ? t('trouble.letIn', { origin }) : '',
			trouble === 'unreachable' && protocol === 'https:' ? t('trouble.overHttps') : '',
			trouble ? detail : '',
		].filter(Boolean),
	);
</script>

<Alert.Root variant="destructive" size="sm" data-trouble={trouble ?? 'unknown'}>
	<Alert.Title>{trouble ? t(`trouble.${trouble}`) : title}</Alert.Title>
	<Alert.Description class="gap-2 pb-1">
		<p class="wrap-anywhere">
			{lead}
			{#if trouble}{t(`trouble.${trouble}.do`)}{:else if !children}{detail}{/if}
		</p>
		{#if children || mayRetry || mayReport || trouble === 'framed' || (trouble && elsewhere)}
			<div class="flex flex-wrap gap-2">
				{#if children}{@render children()}
				{:else if trouble === 'framed'}<OwnWindow />
				{:else if mayRetry}
					<Button size="xs" variant="secondary" onclick={onretry} data-action="try-again"
						>{t('tryAgain')}</Button
					>
				{/if}
				{#if trouble && elsewhere}
					<Button
						size="xs"
						variant="secondary"
						onclick={() => (engineDialog.open = true)}
						data-action="read-elsewhere">{t('engine.other')}</Button
					>
				{/if}
				{#if mayReport}
					<Button
						size="xs"
						variant="ghost"
						onclick={() => (reportDialog.open = true)}
						data-action="report">{t('report.title')}</Button
					>
				{/if}
			</div>
		{/if}
		{#if technical.length > 0}
			<details class="text-xs">
				<summary
					class="hover:text-foreground focus-visible:ring-ring cursor-pointer rounded-sm outline-none focus-visible:ring-2"
					>{t('trouble.detail')}</summary
				>
				{#each technical as each (each)}<p class="pt-1 font-mono wrap-anywhere">{each}</p>{/each}
			</details>
		{/if}
	</Alert.Description>
</Alert.Root>
