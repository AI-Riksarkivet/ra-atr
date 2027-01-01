<script lang="ts">
	// In place of a page: an address that leads nowhere, a page that could not be fetched, or something in the app that
	// broke.
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { Button } from '@ui-kit/core/button';
	import * as Empty from '@ui-kit/core/empty';
	import { toast } from '@ui-kit/core/toast';
	import { t } from '#lib/i18n.svelte.ts';
	import { reportDialog } from '#lib/log/report-dialog.svelte.ts';
	import PageTitle from '#lib/shell/PageTitle.svelte';
	import { isReachable, reachableAgain } from '#lib/shell/reach.ts';

	const what = $derived(page.status === 404 ? 'lost' : page.error?.isMissing ? 'part' : 'broken');

	// A person who has the network again need not press for the page.
	$effect(() => {
		if (what !== 'part') return;
		const left = new AbortController();
		void reachableAgain(left.signal).then((isBack) => isBack && location.reload());
		return () => left.abort();
	});

	/** Where nothing answers, the browser would put a page of its own in place of this one. */
	async function tryAgain(): Promise<void> {
		if (await isReachable()) location.reload();
		else toast.warning(t('part.still'), { id: 'still' });
	}
</script>

<PageTitle of={[t(`${what}.title`)]} />

<Empty.Root class="flex-1" data-stand-in={what}>
	<Empty.Header>
		<Empty.Title>{t(`${what}.title`)}</Empty.Title>
		<Empty.Description>{t(what === 'part' ? 'part.waits' : `${what}.about`)}</Empty.Description>
	</Empty.Header>
	<Empty.Content class="flex-col gap-4">
		<div class="flex flex-wrap justify-center gap-2">
			{#if what === 'part'}
				<Button onclick={tryAgain} data-action="try-again">{t('tryAgain')}</Button>
			{:else}
				<!-- After a fault the app is loaded anew. -->
				<Button href={resolve('/')} data-sveltekit-reload={what === 'broken' || undefined}
					>{t('lost.home')}</Button
				>
			{/if}
			{#if what === 'broken'}
				<Button variant="secondary" onclick={() => (reportDialog.open = true)} data-action="report"
					>{t('report.title')}</Button
				>
			{/if}
		</div>
		{#if page.error?.detail}
			<details class="text-muted-foreground max-w-full text-xs">
				<summary
					class="hover:text-foreground focus-visible:ring-ring cursor-pointer rounded-sm outline-none focus-visible:ring-2"
					>{t('trouble.detail')}</summary
				>
				<p class="pt-1 font-mono wrap-anywhere" lang="en">{page.error.detail}</p>
			</details>
		{/if}
	</Empty.Content>
</Empty.Root>
