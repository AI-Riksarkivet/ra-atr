<script lang="ts">
	// The way out of a page that shows the app inside it: the app in a window of its own, from the start. What is kept
	// in the browser is kept apart for the two, so a page that is open here is not there.
	import { Button } from '@ui-kit/core/button';
	import { ExternalLink } from '@lucide/svelte';
	import { resolve } from '$app/paths';
	import { t } from '#lib/i18n.svelte.ts';
	import { signed } from '#lib/private-space.ts';
</script>

<Button
	size="xs"
	variant="secondary"
	class="self-start"
	href={signed(resolve('/'))}
	target="_blank"
	rel="noreferrer"
	data-action="own-window"
	>{t('ownWindow')}<ExternalLink data-icon="inline-end" /><span class="sr-only"
		>{t('opensNewTab')}</span
	></Button
>
