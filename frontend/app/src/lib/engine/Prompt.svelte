<script lang="ts">
	// How a model on a server is asked, beside the server that it is on.
	import { t } from '#lib/i18n.svelte.ts';
	import type { Asked } from './engine.svelte.ts';
	import PromptField from './PromptField.svelte';
	import RegionsSwitch from './RegionsSwitch.svelte';

	let asked: Asked = $props();
	const isOwn = $derived(asked.own?.words !== undefined);
</script>

{#if !asked.usual.isKnown}<RegionsSwitch isOn={!!asked.own?.asRegions} />{/if}
<details class="group text-xs" data-prompt>
	<summary
		class="text-muted-foreground hover:text-foreground focus-visible:ring-ring w-fit cursor-pointer rounded-sm outline-none focus-visible:ring-2"
		>{[t('prompt'), isOwn && t('prompt.changed')].filter(Boolean).join(' · ')}</summary
	>
	<div class="pt-2"><PromptField {...asked} /></div>
</details>
