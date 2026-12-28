<script lang="ts">
	// Asks for the transcriptions of a volume's pages: files, or the folder that they lie in.
	import * as Alert from '@ui-kit/core/alert';
	import { Button } from '@ui-kit/core/button';
	import { Dialog } from '@ui-kit/core/dialog';
	import { FileInput, FolderOpen } from '@lucide/svelte';
	import { pick } from '#lib/computer.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import { whyFailed } from '#lib/start/open.ts';
	import { DropZone, type SortedOut } from '#lib/ui/drop-zone/index.ts';
	import { whyNoText } from './ask.ts';
	import { importFiles } from './import.ts';
	import { TEXT_FILES } from './take.ts';

	let { open = $bindable() }: { open: boolean } = $props();

	/** Why nothing was imported. */
	let problem = $state<string | null>(null);
	let isImporting = $state(false);

	async function take(files: SortedOut): Promise<void> {
		problem = null;
		isImporting = true;
		try {
			// It knows whose dialog this is, and closes it.
			await importFiles(files);
		} catch (why) {
			problem = whyFailed(why);
		} finally {
			isImporting = false;
		}
	}
</script>

<Dialog.Root
	bind:open
	onOpenChange={() => {
		problem = null;
	}}
>
	<Dialog.Content class="max-w-lg" data-import>
		<Dialog.Title>{t('import.volume')}</Dialog.Title>
		<Dialog.Description>{t('import.volume.how')}</Dialog.Description>
		<div inert={isImporting}>
			<DropZone
				accept={TEXT_FILES}
				title={t('import.drop')}
				dropping={t('import.dropping')}
				hint={problem ? undefined : t('import.kinds')}
				{pick}
				onfiles={(files) => void take(files)}
				onrefused={(files) => (problem = whyNoText(files))}
				onfailed={(why) => (problem = whyFailed(why))}
			>
				{#if problem}
					<Alert.Root variant="warning" size="sm" live="polite">
						<Alert.Description>{problem}</Alert.Description>
					</Alert.Root>
				{/if}
				{#snippet ways(browse)}
					<Button onclick={() => browse()}
						><FileInput data-icon="inline-start" />{t('add.choose')}</Button
					>
					<Button variant="secondary" onclick={() => browse(true)}
						><FolderOpen data-icon="inline-start" />{t('add.folder')}</Button
					>
				{/snippet}
			</DropZone>
		</div>
		<Button variant="secondary" class="justify-self-end" onclick={() => (open = false)}
			>{t('cancel')}</Button
		>
	</Dialog.Content>
</Dialog.Root>
