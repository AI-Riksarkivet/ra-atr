<script lang="ts">
	// The one field that all is opened with: files of this computer, which are dropped, chosen or pasted, a folder of them,
	// or a volume of the National Archives' or of another library's.
	import * as Alert from '@ui-kit/core/alert';
	import { Button } from '@ui-kit/core/button';
	import { FolderOpen, Images, Landmark } from '@lucide/svelte';
	import { isWebAddress, pictureIdIn } from '@ra-atr/reading';
	import { copiedPicture, pick } from '#lib/computer.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import { DropZone } from '#lib/ui/drop-zone/index.ts';
	import OpenArchive from './OpenArchive.svelte';
	import { OPENED, openFiles, whyFailed, whyRefused } from './open.ts';

	/** Why nothing was opened. It stands where the field says else what it takes. */
	let problem = $state<string | null>(null);
	/** What the person has of an archive's volume; null while the field is there for files. */
	let reference = $state<string | null>(null);
	const isForFiles = $derived(reference === null);
	let archiveButton = $state<HTMLElement | null>(null);

	/** The address of a page or a manifest, or a reference code, that is pasted is what they want opened. */
	function takeReference({ clipboardData, target }: ClipboardEvent): void {
		if ((target as Element).closest?.('input, textarea')) return;
		const text = clipboardData?.getData('text/plain').trim() ?? '';
		if (pictureIdIn(text) || isWebAddress(text) || /^SE\/\S/i.test(text)) reference = text;
	}
</script>

<svelte:window onpaste={takeReference} />

<DropZone
	accept={OPENED}
	title={t('add.drop')}
	dropping={t('add.dropping')}
	hint={problem ? undefined : t('add.kinds')}
	class="max-w-180"
	{pick}
	{copiedPicture}
	onfiles={(dropped) => {
		problem = null;
		openFiles(dropped).catch((why) => (problem = whyFailed(why)));
	}}
	onrefused={(dropped) => (problem = whyRefused(dropped))}
	onfailed={(why) => (problem = whyFailed(why))}
	instead={isForFiles ? undefined : archive}
>
	{#if problem}
		<Alert.Root variant="warning" size="sm" live="polite">
			<Alert.Description>{problem}</Alert.Description>
		</Alert.Root>
	{/if}
	{#snippet ways(browse)}
		<Button
			variant={isForFiles ? 'default' : 'secondary'}
			onclick={() => browse()}
			data-action="choose-files"><Images data-icon="inline-start" />{t('add.choose')}</Button
		>
		<Button variant="secondary" onclick={() => browse(true)} data-action="choose-folder"
			><FolderOpen data-icon="inline-start" />{t('add.folder')}</Button
		>
		<Button
			bind:ref={archiveButton}
			variant="secondary"
			aria-pressed={!isForFiles}
			onclick={() => {
				problem = null;
				reference = isForFiles ? '' : null;
			}}
			data-action="choose-archive"><Landmark data-icon="inline-start" />{t('archive.title')}</Button
		>
	{/snippet}
</DropZone>

{#snippet archive()}
	{#if reference !== null}
		<OpenArchive
			bind:reference
			onleave={() => {
				reference = null;
				archiveButton?.focus();
			}}
		/>
	{/if}
{/snippet}
