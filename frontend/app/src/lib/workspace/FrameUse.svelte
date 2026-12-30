<script lang="ts">
	// While a frame can be drawn on the page: what becomes of it.
	import * as ToggleGroup from '@ui-kit/core/toggle-group';
	import { t } from '#lib/i18n.svelte.ts';
	import { look } from './look.svelte.ts';
	import StageBar from './StageBar.svelte';

	const USES = ['read', 'write'] as const;
</script>

<StageBar said={t('tools.region.how')}>
	<ToggleGroup.Root
		bind:value={() => look.frame, (use) => (look.frame = use as (typeof USES)[number])}
		label={t('tools.region.does')}
		size="sm"
	>
		{#each USES as use (use)}
			<ToggleGroup.Item value={use}>{t(`tools.region.${use}`)}</ToggleGroup.Item>
		{/each}
	</ToggleGroup.Root>
</StageBar>
