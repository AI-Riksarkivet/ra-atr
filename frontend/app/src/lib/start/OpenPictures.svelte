<script lang="ts">
	// The card that opens pictures from this computer: dropped, chosen or pasted, one or a folder of them.
	import * as Alert from '@ui-kit/core/alert';
	import { Button } from '@ui-kit/core/button';
	import { FolderOpen } from '@lucide/svelte';
	import { copiedPicture, pick } from '#lib/computer.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import { DropZone } from '#lib/ui/drop-zone/index.ts';
	import { OPENED, openFiles, whyFailed, whyRefused } from './open.ts';

	/** Why nothing was opened. It stands where the zone says else what it takes. */
	let problem = $state<string | null>(null);
</script>

<DropZone
	accept={OPENED}
	title={t('add.drop')}
	dropping={t('add.dropping')}
	hint={problem ? undefined : t('add.kinds')}
	class="h-full"
	{pick}
	{copiedPicture}
	onfiles={(dropped) => {
		problem = null;
		openFiles(dropped).catch((why) => (problem = whyFailed(why)));
	}}
	onrefused={(dropped) => (problem = whyRefused(dropped))}
	onfailed={(why) => (problem = whyFailed(why))}
>
	{#snippet children(browse)}
		{#if problem}
			<Alert.Root variant="warning" size="sm" live="polite" class="basis-full text-left">
				<Alert.Description>{problem}</Alert.Description>
			</Alert.Root>
		{/if}
		<Button variant="secondary" size="sm" onclick={() => browse(true)}>
			<FolderOpen data-icon="inline-start" />{t('add.folder')}
		</Button>
	{/snippet}
</DropZone>
