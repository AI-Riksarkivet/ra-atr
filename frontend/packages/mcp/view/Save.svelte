<script lang="ts">
	// All pages that were read as one file, in the format that somebody needs.
	import { Button } from '@ui-kit/core/button';
	import * as DropdownMenu from '@ui-kit/core/dropdown-menu';
	import { Download } from '@lucide/svelte';
	import { EXPORT_FORMATS, hasContentFor, type FormatId } from '@ra-atr/document';
	import type { Chat } from './chat.svelte.ts';
	import type { PagePictures } from './page-pictures.svelte.ts';

	let {
		chat,
		pictures,
		name,
		onfailed,
	}: { chat: Chat; pictures: PagePictures; name: string; onfailed: () => void } = $props();

	const words = $derived(chat.words);
	/** Those that would have something in them: not every page has a table. */
	const formats = $derived(
		EXPORT_FORMATS.filter(({ id }) => pictures.pages.some((page) => hasContentFor(page, id))),
	);

	async function save(format: FormatId): Promise<void> {
		try {
			const file = await pictures.file(format, name);
			if (!(await chat.save(file))) onfailed();
		} catch (error) {
			console.error(error);
			onfailed();
		}
	}
</script>

<DropdownMenu.Root>
	<DropdownMenu.Trigger>
		{#snippet child({ props })}
			<Button
				{...props}
				variant="ghost"
				size="icon-sm"
				aria-label={words.save}
				title={words.save}
				data-action="save"><Download /></Button
			>
		{/snippet}
	</DropdownMenu.Trigger>
	<DropdownMenu.Content align="end" class="min-w-52">
		{#each formats as { id, extension } (id)}
			<DropdownMenu.Item onSelect={() => void save(id)} data-format={id}
				>{words.formats[id]}<span class="text-muted-foreground ml-auto pl-6 text-xs"
					>{extension}</span
				></DropdownMenu.Item
			>
		{/each}
	</DropdownMenu.Content>
</DropdownMenu.Root>
