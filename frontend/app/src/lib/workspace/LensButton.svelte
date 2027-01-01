<script lang="ts">
	// Puts the magnifying glass over the page, or away.
	import { Button } from '@ui-kit/core/button';
	import { ZoomIn } from '@lucide/svelte';
	import { t } from '#lib/i18n.svelte.ts';
	import { keyOf, PAGE_KEYS } from '#lib/keys.ts';
	import { CHOSEN } from '#lib/ui/chosen.ts';
	import { tip } from '#lib/ui/tips/index.ts';
	import { look } from './look.svelte.ts';
	import ToolGroup from './ToolGroup.svelte';

	let {
		hasKey = true,
		narrow,
		narrowWords,
	}: {
		/** Whether its key does the same here. Over a table the letters are written in the cells. */
		hasKey?: boolean;
		/** Its class, and that of its words, for where there is little room. */
		narrow: string;
		narrowWords: string;
	} = $props();
</script>

<ToolGroup>
	<Button
		variant="ghost"
		size="sm"
		class={[narrow, look.lens && CHOSEN]}
		aria-pressed={look.lens}
		aria-keyshortcuts={hasKey ? keyOf(PAGE_KEYS.lens) : undefined}
		{...tip(t(hasKey ? 'tools.lens.about' : 'tools.lens.table'))}
		onclick={() => (look.lens = !look.lens)}
		data-action="lens"
		data-tool="lens"
	>
		<ZoomIn data-icon="inline-start" /><span class={narrowWords}>{t('tools.lens')}</span>
	</Button>
</ToolGroup>
