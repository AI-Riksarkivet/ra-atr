<script lang="ts">
	// What can be done with a volume, in whichever menu it stands.
	import * as DropdownMenu from '@ui-kit/core/dropdown-menu';
	import {
		BookUser,
		Download,
		FileInput,
		FilePlus,
		Pencil,
		Save,
		SpellCheck,
		Trash2,
	} from '@lucide/svelte';
	import { t } from '#lib/i18n.svelte.ts';
	import type { Volume } from '#lib/library/library.svelte.ts';
	import { mayGrow } from '#lib/library/open-archive.ts';
	import { volumeActions } from './volume-actions.svelte.ts';
	import { isBeingSaved, saveVolume } from './volume-files.svelte.ts';

	let { volume }: { volume: Volume } = $props();
</script>

<DropdownMenu.Item onSelect={() => volumeActions.ask('rename', volume)}>
	<Pencil class="text-muted-foreground" />{t('volume.rename')}
</DropdownMenu.Item>
{#if mayGrow(volume)}
	<DropdownMenu.Item onSelect={() => volumeActions.ask('addPages', volume)}>
		<FilePlus class="text-muted-foreground" />{t('volume.addPages')}
	</DropdownMenu.Item>
{/if}
<DropdownMenu.Item onSelect={() => volumeActions.ask('import', volume)}>
	<FileInput class="text-muted-foreground" />{t('import.volume')}
</DropdownMenu.Item>
<DropdownMenu.Item onSelect={() => volumeActions.ask('accuracy', volume)}>
	<SpellCheck class="text-muted-foreground" />{t('accuracy')}
</DropdownMenu.Item>
<DropdownMenu.Item onSelect={() => volumeActions.ask('tags', volume)}>
	<BookUser class="text-muted-foreground" />{t('tags.index')}
</DropdownMenu.Item>
<DropdownMenu.Item onSelect={() => volumeActions.ask('export', volume)}>
	<Download class="text-muted-foreground" />{t('export')}
</DropdownMenu.Item>
<DropdownMenu.Item disabled={isBeingSaved(volume)} onSelect={() => void saveVolume(volume)}>
	<Save class="text-muted-foreground" />{t('volume.save')}
</DropdownMenu.Item>
<DropdownMenu.Item
	disabled={isBeingSaved(volume)}
	onSelect={() => volumeActions.ask('remove', volume)}
>
	<Trash2 class="text-muted-foreground" />{t('volume.close')}
</DropdownMenu.Item>
