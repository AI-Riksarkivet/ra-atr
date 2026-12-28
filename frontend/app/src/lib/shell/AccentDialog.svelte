<script lang="ts">
	// An accent of the person's own. The design system makes the rest of its colours from it, and moves its lightness where
	// it could not be read.
	import { appearance } from '@ui-kit/core/appearance';
	import { Button } from '@ui-kit/core/button';
	import { Dialog } from '@ui-kit/core/dialog';
	import { SwatchPicker } from '@ra-atr/page-viewer/light';
	import { getLocale, t } from '#lib/i18n.svelte.ts';
	import { look } from '#lib/workspace/look.svelte.ts';

	let { open = $bindable(false) }: { open?: boolean } = $props();
</script>

<Dialog.Root bind:open>
	<Dialog.Content class="max-w-xs gap-3 p-3">
		<Dialog.Title class="sr-only">{t('accent')}</Dialog.Title>
		<SwatchPicker
			locale={getLocale()}
			bind:own={() => look.ownColours, (own) => (look.ownColours = own)}
			name={t('accent')}
			value={appearance.accent ?? ''}
			onValueChange={(accent) => appearance.set({ accent })}
			onreset={null}
		/>
		<Dialog.Description class="px-3 text-xs">{t('accent.about')}</Dialog.Description>
		<div class="flex flex-wrap justify-end gap-2 px-3 pb-1">
			<!-- Always there: the dialog keeps its size, and the keyboard its place, when there is nothing to take back. -->
			<Button
				variant="ghost"
				aria-disabled={!appearance.accent}
				onclick={() => appearance.set({ accent: null })}
				data-action="as-designed">{t('accent.theme')}</Button
			>
			<Button variant="secondary" onclick={() => (open = false)}>{t('done')}</Button>
		</div>
	</Dialog.Content>
</Dialog.Root>
