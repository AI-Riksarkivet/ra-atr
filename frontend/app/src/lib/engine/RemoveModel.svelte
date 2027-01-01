<script lang="ts">
	// Removes a model's files from this browser, once the person has said so: it takes a long download to get them back.
	import { AlertDialog } from '@ui-kit/core/alert-dialog';
	import { Button, buttonVariants } from '@ui-kit/core/button';
	import { megabytes } from '#lib/amounts.ts';
	import { getLocale, t } from '#lib/i18n.svelte.ts';
	import { engine } from './engine.svelte.ts';
	import type { BrowserEngine } from './engines.ts';

	let { model }: { model: BrowserEngine } = $props();

	let asking = $state(false);

	function remove(): void {
		// The dialog's own button does not close it.
		asking = false;
		void engine.forget(model.id);
	}
</script>

<Button variant="secondary" size="sm" onclick={() => (asking = true)} data-action="remove-model"
	>{t('engine.remove')}</Button
>

<AlertDialog.Root bind:open={asking}>
	<AlertDialog.Portal>
		<AlertDialog.Overlay />
		<AlertDialog.Content>
			<AlertDialog.Title
				>{t('engine.remove.title', { name: model.name[getLocale()] })}</AlertDialog.Title
			>
			<AlertDialog.Description>
				{t('engine.remove.body', { size: megabytes(model.megabytes, getLocale()) })}
			</AlertDialog.Description>
			<div class="flex justify-end gap-2">
				<AlertDialog.Cancel>{t('cancel')}</AlertDialog.Cancel>
				<AlertDialog.Action onclick={remove} class={buttonVariants({ variant: 'destructive' })}
					>{t('remove')}</AlertDialog.Action
				>
			</div>
		</AlertDialog.Content>
	</AlertDialog.Portal>
</AlertDialog.Root>
