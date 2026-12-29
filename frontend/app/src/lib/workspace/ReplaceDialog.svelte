<script lang="ts">
	// A word that was searched for, to be replaced in the whole volume.
	import { Dialog } from '@ui-kit/core/dialog';
	import { t } from '#lib/i18n.svelte.ts';
	import { titleOf, type Volume } from '#lib/library/library.svelte.ts';
	import ReplacePlaces from './ReplacePlaces.svelte';

	let {
		open = $bindable(false),
		volume,
		query,
	}: {
		open?: boolean;
		volume: Volume;
		/** What was searched for. */
		query: string;
	} = $props();
</script>

<Dialog.Root bind:open>
	<Dialog.Content
		class="flex max-h-[85svh] max-w-3xl flex-col gap-0 overflow-hidden p-0"
		data-replace
	>
		<div class="flex flex-col gap-1 px-5 pt-5 pr-12 pb-3">
			<Dialog.Title class="wrap-anywhere">{t('replace.title', { query })}</Dialog.Title>
			<Dialog.Description>{titleOf(volume)}</Dialog.Description>
		</div>
		<ReplacePlaces {volume} {query} onclose={() => (open = false)} />
	</Dialog.Content>
</Dialog.Root>
