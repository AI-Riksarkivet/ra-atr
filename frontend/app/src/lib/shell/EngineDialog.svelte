<script lang="ts">
	// The choice of what reads. Where it is opened for a page, that is read with what is chosen.
	import { Button } from '@ui-kit/core/button';
	import { Dialog } from '@ui-kit/core/dialog';
	import { ScanText } from '@lucide/svelte';
	import AwayNote from '#lib/engine/AwayNote.svelte';
	import EngineChoice from '#lib/engine/EngineChoice.svelte';
	import { engine } from '#lib/engine/engine.svelte.ts';
	import { isAsReadBy } from '#lib/engine/page-status.ts';
	import { reading } from '#lib/engine/reading.svelte.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import { readPage } from '#lib/workspace/read.ts';
	import { engineDialog } from './engine-dialog.svelte.ts';
	import Meanwhile from './Meanwhile.svelte';

	const id = $props.id();
	const { page } = $derived(engineDialog);
	/** What is chosen has read it already, and would only say the same again. */
	const isRepeat = $derived(!!page && isAsReadBy(page, engine.recordName));
	/** What is chosen can read: no server may be connected yet, and a model may not run on this computer. */
	const canStart = $derived(
		engine.phase === 'ready' || (!!engine.model && engine.fit?.on !== null),
	);
	const canRead = $derived(!!page && !reading.isAsked(page) && !isRepeat && canStart);
	/** While one reads, no other can be chosen. */
	const about = $derived.by(() => {
		if (!reading.mayChange) return t('engine.later');
		return t(page?.groups.length ? 'engine.page.about' : 'engine.about');
	});

	function read(): void {
		engineDialog.open = false;
		if (page) void readPage(page);
	}
</script>

<Dialog.Root bind:open={engineDialog.open}>
	<Dialog.Content class="flex max-h-[90svh] max-w-xl flex-col gap-0 overflow-hidden p-0">
		<div class="flex min-h-0 flex-col gap-5 overflow-y-auto p-7">
			<div class="flex flex-col gap-1.5">
				<Dialog.Title>{t(page ? 'engine.page' : 'engine.title')}</Dialog.Title>
				<div class="flex flex-wrap items-center gap-x-3">
					<Dialog.Description>{about}</Dialog.Description>
					{#if !reading.mayChange}
						<Button
							variant="secondary"
							size="xs"
							class="-my-1"
							onclick={() => reading.stop()}
							data-action="stop-reading">{t('read.stop.what')}</Button
						>
					{/if}
				</div>
			</div>
			{#if reading.picturesAway}<AwayNote pictures />{/if}
			<EngineChoice manages={!page} />
			{#if !page}<Meanwhile />{/if}
		</div>
		<div class="border-border flex items-center justify-end gap-2 border-t px-7 py-4">
			{#if isRepeat}
				<p
					id="{id}-repeat"
					class="text-muted-foreground min-w-36 flex-1 basis-0 text-xs text-pretty"
				>
					{t('engine.page.repeat')}
				</p>
			{/if}
			<Button variant="secondary" onclick={() => (engineDialog.open = false)}
				>{t(page ? 'close' : 'done')}</Button
			>
			{#if page}
				<Button
					class="min-w-0 shrink"
					disabled={!canRead}
					aria-describedby={isRepeat ? `${id}-repeat` : undefined}
					onclick={read}
					data-action="read-with"
					><ScanText data-icon="inline-start" /><span class="truncate"
						>{t('read.with', { name: engine.name })}</span
					></Button
				>
			{/if}
		</div>
	</Dialog.Content>
</Dialog.Root>
