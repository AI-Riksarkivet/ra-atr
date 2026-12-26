<script lang="ts">
	// Says that the open page's scan shows two pages, or one that is not upright, where that was found out too late to do
	// anything about it unasked: the page has been read, or was before the person already.
	import { Button } from '@ui-kit/core/button';
	import { partsOf } from '@ra-atr/document';
	import { t } from '#lib/i18n.svelte.ts';
	import { edits } from '#lib/library/edits.svelte.ts';
	import { library } from '#lib/library/library.svelte.ts';
	import { scans, trueSize } from '#lib/scans/scans.svelte.ts';
	import type { ImageDocument } from '#lib/types.ts';

	let { page }: { page: ImageDocument } = $props();

	const how = $derived(scans.offered(page));
	const as = $derived(how?.as === 'pages' ? 'pages' : 'whole');

	async function accept(): Promise<void> {
		const wanted = how;
		const size = wanted && (await trueSize(page));
		if (size && scans.offered(page)) edits.arrange(page, partsOf(wanted, size));
	}

	function leave(): void {
		page.arrangedByHand = true;
		library.keep(page);
	}
</script>

{#if how}
	<div
		class="border-border bg-card/95 text-card-foreground absolute top-13 left-1/2 z-10 flex w-max max-w-[calc(100%-1rem)] -translate-x-1/2 flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border py-1.5 pr-1.5 pl-3 text-sm shadow-sm backdrop-blur"
		role="status"
		data-scan-offer={as}
	>
		{t(`scan.offer.${as}`)}
		<span class="ml-auto flex gap-1">
			<Button size="sm" variant="ghost" onclick={leave} data-action="leave-scan"
				>{t('scan.offer.leave')}</Button
			>
			<Button size="sm" variant="secondary" onclick={accept} data-action="take-offer"
				>{t(`scan.offer.${as}.do`)}</Button
			>
		</span>
	</div>
{/if}
