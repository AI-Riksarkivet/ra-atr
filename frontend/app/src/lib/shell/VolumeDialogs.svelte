<script lang="ts">
	// What a volume's menu opens: its new name, the pages to add, the transcriptions to import, how much of what was read is wrong, its
	// export, and whether to remove it with what was read.
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { AlertDialog } from '@ui-kit/core/alert-dialog';
	import { Button, buttonVariants } from '@ui-kit/core/button';
	import { Dialog } from '@ui-kit/core/dialog';
	import { Input } from '@ui-kit/core/input';
	import AccuracyDialog from '#lib/accuracy/AccuracyDialog.svelte';
	import { amountOf } from '#lib/amounts.ts';
	import { reading } from '#lib/engine/reading.svelte.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import { library, titleOf } from '#lib/library/library.svelte.ts';
	import { opened } from '#lib/opened.ts';
	import ImportDialog from '#lib/transcriptions/ImportDialog.svelte';
	import ExportDialog from '#lib/workspace/ExportDialog.svelte';
	import TagsDialog from '#lib/workspace/TagsDialog.svelte';
	import AddPages from './AddPages.svelte';
	import { volumeActions as actions } from './volume-actions.svelte.ts';
	import { saveVolume } from './volume-files.svelte.ts';

	const volume = $derived(actions.volume);
	const read = $derived(volume ? reading.readIn(volume.pages) : 0);
	const name = $derived(volume ? titleOf(volume) : '');
	let title = $derived(name);

	async function remove(): Promise<void> {
		// The dialog's own button does not close it.
		actions.done();
		if (!volume) return;
		if (opened.volumeId === volume.id) await goto(resolve('/volumes'));
		reading.leave(volume);
		library.remove(volume.id);
	}

	function rename(e: SubmitEvent): void {
		e.preventDefault();
		if (volume && title.trim()) library.rename(volume, title.trim());
		actions.done();
	}
</script>

<Dialog.Root bind:open={() => actions.asking === 'rename', () => actions.done()}>
	<Dialog.Content>
		<Dialog.Title>{t('volume.rename')}</Dialog.Title>
		<form class="flex flex-col gap-5" onsubmit={rename}>
			<Input bind:value={title} aria-label={t('volume.name')} />
			<div class="flex justify-end gap-2">
				<Button variant="secondary" onclick={() => actions.done()}>{t('cancel')}</Button>
				<Button type="submit">{t('save')}</Button>
			</div>
		</form>
	</Dialog.Content>
</Dialog.Root>

<ImportDialog bind:open={() => actions.asking === 'import', () => actions.done()} />

{#if volume}
	<Dialog.Root bind:open={() => actions.asking === 'addPages', () => actions.done()}>
		<Dialog.Content class="max-w-2xl">
			<Dialog.Title>{t('volume.addPages')}</Dialog.Title>
			<AddPages {volume} onclose={() => actions.done()} />
		</Dialog.Content>
	</Dialog.Root>
	<AccuracyDialog bind:open={() => actions.asking === 'accuracy', () => actions.done()} {volume} />
	<ExportDialog bind:open={() => actions.asking === 'export', () => actions.done()} {volume} />
	<TagsDialog bind:open={() => actions.asking === 'tags', () => actions.done()} {volume} />
{/if}

<AlertDialog.Root bind:open={() => actions.asking === 'remove', () => actions.done()}>
	<AlertDialog.Portal>
		<AlertDialog.Overlay />
		<AlertDialog.Content>
			<AlertDialog.Title>{t('volume.close.title', { name })}</AlertDialog.Title>
			<AlertDialog.Description>
				{read > 0 ? amountOf('volume.close.read', read) : t('volume.close.unread')}
			</AlertDialog.Description>
			<div class="flex flex-wrap justify-end gap-2">
				{#if volume && read > 0}
					<Button
						variant="secondary"
						class="mr-auto"
						onclick={() => {
							actions.done();
							void saveVolume(volume);
						}}
						data-action="save-first">{t('volume.save')}</Button
					>
				{/if}
				<AlertDialog.Cancel>{t('cancel')}</AlertDialog.Cancel>
				<AlertDialog.Action
					onclick={remove}
					class={read > 0 ? buttonVariants({ variant: 'destructive' }) : ''}
					>{t('remove')}</AlertDialog.Action
				>
			</div>
		</AlertDialog.Content>
	</AlertDialog.Portal>
</AlertDialog.Root>
