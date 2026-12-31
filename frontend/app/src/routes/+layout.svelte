<script lang="ts">
	import type { Snippet } from 'svelte';
	import { onMount } from 'svelte';
	import { onNavigate } from '$app/navigation';
	import { appearance } from '@ui-kit/core/appearance';
	import { Toaster } from '@ui-kit/core/toast';
	import '../app.css';
	import { probeBackend } from '#lib/api.ts';
	import { APPEARANCE } from '#lib/appearance-options.ts';
	import { engine } from '#lib/engine/engine.svelte.ts';
	import { getLocale, t } from '#lib/i18n.svelte.ts';
	import { edits } from '#lib/library/edits.svelte.ts';
	import { library } from '#lib/library/library.svelte.ts';
	import { serverCopy } from '#lib/library/server-copy.svelte.ts';
	import AppShell from '#lib/shell/AppShell.svelte';
	import Cleared from '#lib/shell/Cleared.svelte';
	import { clearOut } from '#lib/shell/clear-out.svelte.ts';
	import { tellLost } from '#lib/shell/lost-files.ts';
	import { takeOwnTexts } from '#lib/transcriptions/own-text.ts';
	import { goAlong } from '#lib/shell/going.ts';
	import { tellTogether } from '#lib/workspace/replace-notice.svelte.ts';
	import { noticePlace, windowOver } from '#lib/shell/notice-room.svelte.ts';

	let { children }: { children: Snippet } = $props();

	const over = $derived(windowOver());

	$effect(() => appearance.start(APPEARANCE));
	$effect(() => {
		document.documentElement.lang = getLocale();
	});

	onNavigate(goAlong);

	onMount(() => {
		if (clearOut.phase) return;
		library.onlost = tellLost;
		edits.ontogether = tellTogether;
		void library.restore().then(async () => {
			edits.takeUp();
			// The last visit may have ended before these were there.
			for (const volume of library.volumes.slice()) await takeOwnTexts(volume);
		});
		void engine.start();
		void probeBackend().then((found) => found && serverCopy.start());
	});
</script>

{#if clearOut.phase}
	<Cleared />
{:else}
	<AppShell>{@render children()}</AppShell>
	<Toaster
		offset={noticePlace(over)}
		containerAriaLabel={t('notices')}
		closeButtonAriaLabel={t('notices.close')}
	/>
{/if}
