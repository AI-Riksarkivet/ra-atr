<script lang="ts">
	// In place of the app, while everything goes that it keeps on this computer, and after that.
	import { resolve } from '$app/paths';
	import { Button } from '@ui-kit/core/button';
	import * as Empty from '@ui-kit/core/empty';
	import { t } from '#lib/i18n.svelte.ts';
	import { clearOut } from './clear-out.svelte.ts';

	const phase = $derived(clearOut.phase ?? 'removing');
</script>

<svelte:head>
	<title>{`${t(`cleared.${phase}`)} · ${t('app.title')}`}</title>
</svelte:head>

<main class="flex h-svh flex-col">
	<Empty.Root class="flex-1" data-cleared={phase}>
		<Empty.Header aria-live="polite">
			<Empty.Title>{t(`cleared.${phase}`)}</Empty.Title>
			{#if phase !== 'removing'}
				<Empty.Description>{t(`cleared.${phase}.about`)}</Empty.Description>
			{/if}
		</Empty.Header>
		<Empty.Content class="flex-col gap-4">
			{#if phase === 'done'}
				<Button href={resolve('/')} data-sveltekit-reload data-action="begin-anew"
					>{t('cleared.again')}</Button
				>
			{:else if phase === 'failed'}
				<Button onclick={() => clearOut.remove()} data-action="try-again">{t('tryAgain')}</Button>
				<p class="text-muted-foreground font-mono text-xs wrap-anywhere" lang="en">
					{clearOut.why}
				</p>
			{/if}
		</Empty.Content>
	</Empty.Root>
</main>
