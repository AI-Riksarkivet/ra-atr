<script lang="ts">
	// While the regions of the page are put in order: they are pressed one after the other, or all are sorted at once.
	import { Button } from '@ui-kit/core/button';
	import { t } from '#lib/i18n.svelte.ts';
	import { tip } from '#lib/ui/tips/index.ts';
	import StageBar from './StageBar.svelte';
	import type { TextView } from './text-view.svelte.ts';

	let { view, pressed }: { view: TextView; pressed: readonly string[] } = $props();
</script>

<StageBar said={t('order.how')}>
	<span class="text-muted-foreground whitespace-nowrap tabular-nums" role="status"
		>{t('n.of', { n: pressed.length, total: view.page.groups.length })}</span
	>
	<Button
		variant="secondary"
		size="xs"
		{...tip(t('order.byPlace.how'))}
		data-action="order-by-place"
		onclick={() => view.ordering.byPlace()}>{t('order.byPlace')}</Button
	>
	<Button variant="secondary" size="xs" onclick={() => view.ordering.end(false)}
		>{t('cancel')}</Button
	>
	<Button size="xs" data-action="order-done" onclick={() => view.ordering.end(true)}
		>{t('done')}</Button
	>
</StageBar>
