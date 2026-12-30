<script lang="ts">
	// At the end of a page's text: a person who has come there can say that all of it is right as it stands.
	import { Button } from '@ui-kit/core/button';
	import { Check, CheckCheck } from '@lucide/svelte';
	import { outcomeOf } from '#lib/engine/outcome.svelte.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import { keyOf, PAGE_KEYS } from '#lib/keys.ts';
	import { aboutText, isByHand } from '#lib/library/versions.ts';
	import type { ImageDocument } from '#lib/types.ts';
	import { tip } from '#lib/ui/tips/index.ts';
	import { checkPage, mayCheck } from './check-page.ts';

	let { page }: { page: ImageDocument } = $props();
</script>

<!-- Whoever has written all of it need not be told that they have been through it. -->
{#if mayCheck(page) && !isByHand(aboutText(page))}
	<div class="flex min-h-8 items-center px-3 py-3 text-sm" data-check-page>
		{#if outcomeOf(page) === 'checked'}
			<span class="text-muted-foreground flex items-center gap-2"
				><Check class="text-success size-4" />{t('page.isChecked')}</span
			>
		{:else}
			<Button
				variant="secondary"
				size="sm"
				aria-keyshortcuts={keyOf(PAGE_KEYS.checkPage)}
				{...tip(t('page.check.about'))}
				data-action="check-page"
				onclick={() => checkPage(page)}
				><CheckCheck data-icon="inline-start" />{t('page.check')}</Button
			>
		{/if}
	</div>
{/if}
