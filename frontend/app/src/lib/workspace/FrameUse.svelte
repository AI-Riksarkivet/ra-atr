<script lang="ts">
	// Over the page while a frame can be drawn on it: what becomes of the frame.
	import * as ToggleGroup from '@ui-kit/core/toggle-group';
	import { t } from '#lib/i18n.svelte.ts';
	import { look } from './look.svelte.ts';

	const USES = ['read', 'write'] as const;
</script>

<div
	class="border-border bg-card/95 text-card-foreground absolute top-3 left-1/2 z-10 flex w-max max-w-[calc(100%-1.5rem)] -translate-x-1/2 items-center gap-2 rounded-md border py-1 pr-1 pl-3 text-xs shadow-sm backdrop-blur"
	data-frame-use
>
	<p>{t('tools.region.how')}</p>
	<ToggleGroup.Root
		bind:value={() => look.frame, (use) => (look.frame = use as (typeof USES)[number])}
		label={t('tools.region.does')}
		size="sm"
	>
		{#each USES as use (use)}
			<ToggleGroup.Item value={use}>{t(`tools.region.${use}`)}</ToggleGroup.Item>
		{/each}
	</ToggleGroup.Root>
</div>
