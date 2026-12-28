<script lang="ts">
	import type { Snippet } from 'svelte';
	import { onMount } from 'svelte';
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
	import { tellLost } from '#lib/shell/lost-files.ts';
	import { noticeRoom } from '#lib/shell/notice-room.svelte.ts';

	let { children }: { children: Snippet } = $props();

	$effect(() => appearance.start(APPEARANCE));
	$effect(() => {
		document.documentElement.lang = getLocale();
	});

	onMount(() => {
		library.onlost = tellLost;
		void library.restore().then(() => edits.takeUp());
		void engine.start();
		void probeBackend().then((found) => found && serverCopy.start());
	});
</script>

<AppShell>{@render children()}</AppShell>
<Toaster
	offset={{ bottom: `calc(2.75rem + ${noticeRoom.taken}px)`, right: '1.5rem' }}
	containerAriaLabel={t('notices')}
	closeButtonAriaLabel={t('notices.close')}
/>
