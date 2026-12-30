<script lang="ts">
	// The choice of what reads, or only of what the model that reads is asked. Where it is opened for a page, that is read
	// with what is chosen.
	import { Button } from '@ui-kit/core/button';
	import { Dialog } from '@ui-kit/core/dialog';
	import { ScanText } from '@lucide/svelte';
	import AwayNote from '#lib/engine/AwayNote.svelte';
	import EngineChoice from '#lib/engine/EngineChoice.svelte';
	import { engine } from '#lib/engine/engine.svelte.ts';
	import PromptField from '#lib/engine/PromptField.svelte';
	import { reading } from '#lib/engine/reading.svelte.ts';
	import RegionsSwitch from '#lib/engine/RegionsSwitch.svelte';
	import SmallModels from '#lib/engine/SmallModels.svelte';
	import { t } from '#lib/i18n.svelte.ts';
	import { keyIn, keyOf, PAGE_KEYS } from '#lib/keys.ts';
	import { readPage } from '#lib/workspace/read.ts';
	import { engineDialog } from './engine-dialog.svelte.ts';
	import Meanwhile from './Meanwhile.svelte';

	const id = $props.id();
	const { page, isRepeat, canRead } = $derived(engineDialog);
	/** What the model is asked, where only that is to be changed. The server that it is on may be gone meanwhile. */
	const asked = $derived(engineDialog.isOfPrompt ? engine.asked : null);
	/** While one reads, no other can be chosen. */
	const about = $derived.by(() => {
		if (!reading.mayChange) return t('engine.later');
		const isKept = !!page?.groups.length;
		if (!asked) return t(isKept ? 'engine.page.about' : 'engine.about');
		return [isKept && t('engine.page.about'), t('prompt.holds')].filter(Boolean).join(' ');
	});
	const title = $derived(asked ? 'read.prompt' : page ? 'engine.page' : 'engine.title');

	function read(): void {
		engineDialog.open = false;
		if (page) void readPage(page);
	}

	/** The key that reads the page does so here as well: a prompt is seldom right at once. */
	function onkeydown(e: KeyboardEvent): void {
		if (keyIn(PAGE_KEYS, e) !== 'read') return;
		// An address that is being typed is not chosen yet.
		if (!canRead || (e.target as Element).closest('form')) return;
		e.preventDefault();
		read();
	}
</script>

<Dialog.Root bind:open={engineDialog.open}>
	<!-- Held at its top: its two sides are not equally high, and what is pressed is to stay where it is. -->
	<Dialog.Content
		class="top-[6svh] flex max-h-[88svh] max-w-2xl translate-y-0 flex-col gap-0 overflow-hidden p-0"
		{onkeydown}
	>
		<div class="flex min-h-0 flex-col gap-5 overflow-y-auto p-7">
			<div class="flex flex-col gap-1.5">
				<Dialog.Title>{t(title)}</Dialog.Title>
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
			{#if asked}
				<PromptField {...asked} />
				{#if !asked.usual.isKnown}<RegionsSwitch isOn={!!asked.own?.asRegions} />{/if}
			{:else}
				<EngineChoice manages={!page} />
				{#if !page}<SmallModels /><Meanwhile />{/if}
			{/if}
		</div>
		<div class="border-border flex items-center justify-end gap-2 border-t px-7 py-4">
			{#if isRepeat}
				<p
					id="{id}-repeat"
					class="text-muted-foreground min-w-36 flex-1 basis-0 text-xs text-pretty"
				>
					{t(asked ? 'prompt.repeat' : 'engine.page.repeat')}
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
					aria-keyshortcuts={keyOf(PAGE_KEYS.read)}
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
