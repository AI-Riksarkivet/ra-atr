<script lang="ts">
	// What has become of a volume's scans: how many openings were cut into their two pages and how many scans were turned,
	// or how far that has come. It opens what is done with them without asking.
	import { Button } from '@ui-kit/core/button';
	import * as Popover from '@ui-kit/core/popover';
	import { Spinner } from '@ui-kit/core/spinner';
	import { ChevronDown, SquareSplitHorizontal } from '@lucide/svelte';
	import { amountOf } from '#lib/amounts.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import { library, type Volume } from '#lib/library/library.svelte.ts';
	import { scans } from '#lib/scans/scans.svelte.ts';
	import { tallyOf } from '#lib/scans/tally.ts';
	import { tip } from '#lib/ui/tips/index.ts';
	import ScansUnasked from './ScansUnasked.svelte';

	let { volume }: { volume: Volume } = $props();

	const tally = $derived(tallyOf(volume.pages));
	const waiting = $derived(scans.waitingIn(volume));
	/** All of a folder's scans are looked at, and an archive's as they come into view. */
	const total = $derived(library.isTakingIn(volume) ? tally.scans : tally.settled + waiting);
	const isLooking = $derived(scans.isOn && total > tally.settled);
	const done = $derived(
		[
			tally.cut > 0 && amountOf('scan.tally.cut', tally.cut),
			tally.turned > 0 && amountOf('scan.tally.turned', tally.turned),
		]
			.filter(Boolean)
			.join(', ') || t('scan.tally.none'),
	);
</script>

<Popover.Root>
	<Popover.Trigger>
		{#snippet child({ props })}
			<Button
				{...props}
				variant="secondary"
				size="sm"
				class="max-w-full"
				{...tip(t('scan.tally.about'))}
				data-action="scans"
				data-scans={isLooking ? 'looking' : 'done'}
			>
				{#if isLooking}
					<Spinner size="sm" data-icon="inline-start" aria-hidden="true" />
					<span class="truncate tabular-nums"
						>{t('scan.tally.looking', { n: tally.settled, total })}</span
					>
				{:else}
					<SquareSplitHorizontal data-icon="inline-start" /><span class="truncate">{done}</span>
				{/if}
				<ChevronDown class="text-muted-foreground -mx-0.5" />
			</Button>
		{/snippet}
	</Popover.Trigger>
	<Popover.Content align="start" class="w-80 p-4" aria-label={t('scan.tally.about')}>
		<ScansUnasked />
		{#if scans.isOn && !isLooking && tally.settled < tally.scans}
			<p class="text-muted-foreground mt-2.5 text-xs text-pretty" data-scans-left>
				{t('scan.tally.partly', { n: tally.settled, total: tally.scans })}
			</p>
		{/if}
	</Popover.Content>
</Popover.Root>
<span class="sr-only" role="status">{isLooking ? '' : done}</span>
