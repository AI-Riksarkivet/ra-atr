<script lang="ts">
	// What there is to say of what reads, for as long as it is so: it is being started, asks something, is away or cannot be
	// started, or the archive gives no pictures. It lies over the pages, where the passing notices come, so that nothing
	// moves when it comes and goes. Whoever has closed it finds it behind the header's button, which still says it in short.
	import { Button } from '@ui-kit/core/button';
	import { CircleAlert, TriangleAlert, X } from '@lucide/svelte';
	import AwayNote from '#lib/engine/AwayNote.svelte';
	import EngineState from '#lib/engine/EngineState.svelte';
	import { engine } from '#lib/engine/engine.svelte.ts';
	import { reading } from '#lib/engine/reading.svelte.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import { engineNotice } from './engine-notice.svelte.ts';
	import { noticeRoom } from './notice-room.svelte.ts';
</script>

{#if engineNotice.isShown}
	<div
		class="bg-popover text-popover-foreground shadow-float fixed right-6 bottom-11 z-20 flex max-h-[70svh] w-96 gap-3 overflow-y-auto rounded-lg p-3 transition-[opacity,translate] duration-(--duration-base) ease-(--ease-ui-out) motion-reduce:transition-none print:hidden starting:translate-y-2 starting:opacity-0"
		bind:offsetHeight={() => noticeRoom.taken, (height) => (noticeRoom.taken = height + 8)}
		{@attach () => () => (noticeRoom.taken = 0)}
		data-engine-notice
	>
		{#if engine.told === 'failed'}
			<CircleAlert class="text-destructive-ink mt-1 size-4 shrink-0" aria-hidden="true" />
		{:else if engine.told !== 'loading'}
			<TriangleAlert class="text-warning mt-1 size-4 shrink-0" aria-hidden="true" />
		{/if}
		<!-- An alert has a box of its own elsewhere; here it is in one, with the letters of a passing notice. -->
		<div
			class="min-w-0 flex-1 pt-0.5 **:data-[slot=alert]:border-0 **:data-[slot=alert]:bg-transparent **:data-[slot=alert]:p-0 **:data-[slot=alert-description]:text-xs **:data-[slot=alert-title]:text-sm"
		>
			{#if engineNotice.isOfPictures}
				<AwayNote apart pictures />
			{:else}
				<EngineState apart stops={!reading.busy} />
			{/if}
		</div>
		<!-- A question is answered. -->
		{#if engine.told !== 'asking'}
			<Button
				variant="ghost"
				size="icon-xs"
				class="text-muted-foreground"
				aria-label={t('notices.close')}
				onclick={() => engineNotice.close()}
				data-action="close-notice"><X /></Button
			>
		{/if}
	</div>
{/if}
