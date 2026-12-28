<script lang="ts">
	// The whole screen for the app, and back again. Where the browser does not give it to a page there is no button.
	import { Expand, Shrink } from '@lucide/svelte';
	import { t } from '#lib/i18n.svelte.ts';
	import { PAGE_KEYS } from '#lib/keys.ts';
	import { fullScreen } from '#lib/ui/full-screen.svelte.ts';
	import ToolButton from './ToolButton.svelte';

	let { size }: { size?: 'icon-xs' | 'icon-sm' } = $props();
</script>

{#if fullScreen.isThere}
	<ToolButton
		{size}
		label={t(fullScreen.isOn ? 'tools.fullscreen.leave' : 'tools.fullscreen')}
		about={fullScreen.isOn ? undefined : t('tools.fullscreen.about')}
		icon={fullScreen.isOn ? Shrink : Expand}
		key={PAGE_KEYS.fullscreen}
		onclick={() => fullScreen.turn()}
		data-action="fullscreen"
	/>
{/if}
