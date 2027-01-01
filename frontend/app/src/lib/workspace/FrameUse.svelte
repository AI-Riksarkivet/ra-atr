<script lang="ts">
	// Beside the tool that draws a frame on the page: what becomes of the frame. Choosing it takes up the tool.
	import type { Component } from 'svelte';
	import { Button } from '@ui-kit/core/button';
	import * as DropdownMenu from '@ui-kit/core/dropdown-menu';
	import { ChevronDown, PencilLine, ScanText, type LucideProps } from '@lucide/svelte';
	import { t } from '#lib/i18n.svelte.ts';
	import { tip } from '#lib/ui/tips/index.ts';
	import { look } from './look.svelte.ts';

	type Use = typeof look.frame;
	const USES: Readonly<Record<Use, Component<LucideProps>>> = { read: ScanText, write: PencilLine };
</script>

<DropdownMenu.Root>
	<DropdownMenu.Trigger>
		{#snippet child({ props })}
			<Button
				{...props}
				variant="ghost"
				size="icon-xs"
				class="w-5"
				aria-label={t('tools.region.does')}
				{...tip(t(`tools.region.${look.frame}`))}
				data-frame-use={look.frame}><ChevronDown class="text-muted-foreground" /></Button
			>
		{/snippet}
	</DropdownMenu.Trigger>
	<DropdownMenu.Content align="start">
		<DropdownMenu.Label>{t('tools.region.how')}</DropdownMenu.Label>
		<DropdownMenu.RadioGroup
			bind:value={() => look.frame, (use) => (look.frame = use as Use)}
			aria-label={t('tools.region.does')}
		>
			{#each Object.entries(USES) as [use, Icon] (use)}
				<DropdownMenu.RadioItem value={use} onSelect={() => (look.tool = 'region')}
					><Icon class="text-muted-foreground" />{t(
						`tools.region.${use as Use}`,
					)}</DropdownMenu.RadioItem
				>
			{/each}
		</DropdownMenu.RadioGroup>
	</DropdownMenu.Content>
</DropdownMenu.Root>
