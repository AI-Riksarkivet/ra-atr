<script lang="ts">
	// The colour of what a search has found: on the page, in the texts and among the places where a word is replaced. It is
	// the one that the menu "Layers" has too.
	import { LOOK_WORDS, SwatchPicker } from '@ra-atr/page-viewer/light';
	import { Button } from '@ui-kit/core/button';
	import * as Popover from '@ui-kit/core/popover';
	import { ChevronDown } from '@lucide/svelte';
	import { getLocale, t } from '#lib/i18n.svelte.ts';
	import { tip } from '#lib/ui/tips/index.ts';
	import { look } from '#lib/workspace/look.svelte.ts';

	const name = $derived(t('search.colour', { found: LOOK_WORDS[getLocale()].found }));
</script>

<Popover.Root>
	<Popover.Trigger>
		{#snippet child({ props })}
			<Button
				{...props}
				variant="secondary"
				size="sm"
				class="shrink-0 px-2"
				aria-label={name}
				{...tip(t('search.colour.how'))}
				data-found-colour
			>
				<span
					style:background={look.markLook.found.colour}
					class="ring-foreground/25 size-4 rounded-xs ring-1 forced-color-adjust-none ring-inset"
					aria-hidden="true"
				></span>
				<ChevronDown data-icon="inline-end" class="text-muted-foreground" />
			</Button>
		{/snippet}
	</Popover.Trigger>
	<Popover.Content align="start" class="w-auto text-sm" aria-label={name}>
		<SwatchPicker
			locale={getLocale()}
			{name}
			bind:own={() => look.ownColours, (own) => (look.ownColours = own)}
			value={look.markLook.found.colour}
			onValueChange={(colour) => look.paintFound(colour)}
		/>
	</Popover.Content>
</Popover.Root>
