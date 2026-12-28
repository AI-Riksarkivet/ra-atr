<script lang="ts">
	// What can be done with the box that is chosen on the page: read what is in it again, or take it away.
	import { Button } from '@ui-kit/core/button';
	import { ScanText, Table, Trash2 } from '@lucide/svelte';
	import type { PageTarget } from '@ra-atr/page-viewer';
	import { reading } from '#lib/engine/reading.svelte.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import { keyOf, PAGE_KEYS } from '#lib/keys.ts';
	import type { ImageDocument } from '#lib/types.ts';
	import { tip } from '#lib/ui/tips/index.ts';
	import { canBeTable, readBlock, readLine } from './read.ts';

	let {
		page,
		target,
		onread,
		onremove,
	}: {
		page: ImageDocument;
		target: PageTarget;
		/** It is being read: these buttons go away until it is. */
		onread: () => void;
		onremove: () => void;
	} = $props();

	const group = $derived(page.groups.find(({ id }) => id === target.group));
	const line = $derived(page.lines.find(({ id }) => id === target.line));
	/** Its text is that of another box: the person may want to know what is in this one. */
	const isBehind = $derived((line ?? group)?.reshaped);
	const again = $derived(t(line ? 'line.again' : 'block.again'));

	async function read(asTable?: boolean): Promise<void> {
		if (line) await readLine(page, line);
		else if (group) await readBlock(page, group, asTable);
		if (reading.isAsked(page)) onread();
	}
</script>

{#if line || group?.rect}
	<Button
		variant={isBehind ? 'default' : 'ghost'}
		size={isBehind ? 'xs' : 'icon-xs'}
		{...isBehind ? tip(again) : { 'aria-label': again }}
		onclick={() => read()}
		data-action="read-box"><ScanText />{isBehind ? t('read.again') : ''}</Button
	>
{/if}
{#if !line && group && canBeTable(group)}
	<Button
		variant="ghost"
		size="icon-xs"
		aria-label={t('block.asTable')}
		onclick={() => read(true)}
		data-action="read-table"><Table /></Button
	>
{/if}
<Button
	variant="ghost"
	size="icon-xs"
	aria-label={t(line ? 'line.remove' : 'block.remove')}
	aria-keyshortcuts={keyOf(PAGE_KEYS.remove)}
	onclick={onremove}
	data-action="remove-box"><Trash2 /></Button
>
