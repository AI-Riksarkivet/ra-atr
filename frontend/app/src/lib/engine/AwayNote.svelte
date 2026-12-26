<script lang="ts">
	// What reads is away for a while, or the archive with its pictures: since when, and that the app tries it again by
	// itself. Nobody has to do anything, but they may try it at once, read with something else, or give it up.
	import * as Alert from '@ui-kit/core/alert';
	import { Button } from '@ui-kit/core/button';
	import { Spinner } from '@ui-kit/core/spinner';
	import { t } from '#lib/i18n.svelte.ts';
	import { engineDialog } from '#lib/shell/engine-dialog.svelte.ts';
	import { awayInWords } from './away-in-words.ts';
	import { engine } from './engine.svelte.ts';
	import { reading } from './reading.svelte.ts';

	let {
		apart = false,
		pictures = false,
	}: {
		/** It stands apart from the choice of what reads, and offers that. */
		apart?: boolean;
		/** It is the archive that is away. */
		pictures?: boolean;
	} = $props();

	const { why, absence, title, about } = $derived(awayInWords(pictures));
</script>

<Alert.Root variant="warning" size="sm" data-away={why}>
	<Alert.Title>{title}</Alert.Title>
	<Alert.Description class="gap-2 pb-1">
		<p class="text-pretty">
			{about}
			<!-- It looks the same from here when something else refuses the app while the server is gone. -->
			{#if why === 'closed'}{t('away.closed.key')}{/if}
		</p>
		<div class="flex flex-wrap gap-2">
			<Button
				size="xs"
				variant="secondary"
				aria-disabled={absence?.isTried}
				onclick={() => absence?.tryNow()}
				data-action="try-now"
			>
				{#if absence?.isTried}<Spinner size="sm" label={t('engine.connecting')} />{/if}
				{t('away.now')}
			</Button>
			{#if apart && !pictures}
				<Button
					size="xs"
					variant="secondary"
					onclick={() => (engineDialog.open = true)}
					data-action="read-elsewhere">{t('engine.other')}</Button
				>
			{/if}
			<!-- While pages are read the header has a button that stops it, but none can press it behind the dialog. -->
			{#if !apart || !reading.busy}
				<Button
					size="xs"
					variant="ghost"
					onclick={() => (reading.busy ? reading.stop() : engine.unload())}
					data-action="give-up">{t(reading.busy ? 'read.stop' : 'cancel')}</Button
				>
			{/if}
		</div>
	</Alert.Description>
</Alert.Root>
