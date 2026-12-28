<script lang="ts">
	// Every key of the app and what it does, from the one table that the keys themselves are asked of (`keys.ts`). After
	// the workbench's own sheet of shortcuts.
	import { Button } from '@ui-kit/core/button';
	import { Kbd } from '@ui-kit/core/kbd';
	import * as Sheet from '@ui-kit/core/sheet';
	import { X } from '@lucide/svelte';
	import { pressed, printed } from '@ra-atr/page-viewer/light';
	import { t } from '#lib/i18n.svelte.ts';
	import { EVERYWHERE, KEY_GROUPS, takesKeys } from '#lib/keys.ts';
	import { keySheet } from './key-sheet.svelte.ts';

	let list = $state<HTMLElement>();

	function onkeydown(e: KeyboardEvent): void {
		if (e.defaultPrevented || !pressed(e, EVERYWHERE.sheet) || takesKeys(e.target)) return;
		e.preventDefault();
		keySheet.open = true;
	}
</script>

<svelte:window {onkeydown} />

<Sheet.Root bind:open={keySheet.open}>
	<Sheet.Content
		showCloseButton={false}
		class="gap-0 data-[side=right]:sm:max-w-md"
		onOpenAutoFocus={(e) => {
			// To the list, which the arrow keys then scroll.
			e.preventDefault();
			list?.focus();
		}}
		data-keys
	>
		<Sheet.Header class="flex-row items-start justify-between gap-3 pb-3">
			<div class="flex flex-col gap-1">
				<Sheet.Title class="text-lg">{t('keys.title')}</Sheet.Title>
				<Sheet.Description class="text-xs">{t('keys.about')}</Sheet.Description>
			</div>
			<Button
				variant="ghost"
				size="icon-sm"
				aria-label={t('close')}
				onclick={() => (keySheet.open = false)}><X /></Button
			>
		</Sheet.Header>
		<!-- svelte-ignore a11y_no_noninteractive_tabindex (a long list is scrolled with the arrow keys) -->
		<div
			bind:this={list}
			class="border-border focus-visible:ring-ring flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto border-t px-4 py-4 outline-none focus-visible:ring-2 focus-visible:ring-inset"
			role="region"
			aria-label={t('keys.title')}
			tabindex="0"
		>
			{#each KEY_GROUPS as { heading, keys } (heading)}
				<section aria-label={t(heading)}>
					<h3 class="text-muted-foreground mb-1 text-xs">{t(heading)}</h3>
					<dl>
						{#each Object.entries(keys) as [name, key] (name)}
							<div
								class="border-border/60 flex items-center justify-between gap-6 border-b py-1.5 last:border-b-0"
							>
								<dt class="min-w-0 text-sm">{t(key.does)}</dt>
								<dd class="flex shrink-0 flex-wrap items-center justify-end gap-x-2 gap-y-1">
									{#each printed(key) as caps, i (i)}
										<span class="flex items-center gap-0.5">
											{#if i > 0}<span class="sr-only">{t('keys.or')}</span>{/if}
											{#each caps as cap, at (at)}
												{#if at > 0}<span class="sr-only">+</span>{/if}<Kbd class="text-foreground"
													>{cap}</Kbd
												>
											{/each}
										</span>
									{/each}
								</dd>
							</div>
						{/each}
					</dl>
				</section>
			{/each}
		</div>
	</Sheet.Content>
</Sheet.Root>
