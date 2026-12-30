<script lang="ts">
	// The parts of the app, always in the same place: from each of them the others are one press away.
	import { page as visited } from '$app/state';
	import { resolve } from '$app/paths';
	import { Button } from '@ui-kit/core/button';
	import { t } from '#lib/i18n.svelte.ts';
	import { serverCopy } from '#lib/library/server-copy.svelte.ts';
	import { CHOSEN } from '#lib/ui/chosen.ts';
	import { tip } from '#lib/ui/tips/index.ts';

	const path = $derived(visited.url.pathname);
	/** A volume and its pages belong to the volumes. */
	const inVolumes = $derived(path === resolve('/') || path === resolve('/viewer'));
	/** `page`: this very one. `true`: something that belongs to it is shown. */
	const here = (is: boolean, isItself = is) => (isItself ? 'page' : is ? 'true' : undefined);
</script>

<nav class="flex shrink-0 items-center gap-1" aria-label={t('nav.label')} data-parts>
	<Button
		variant="ghost"
		size="sm"
		href={resolve('/')}
		class={[inVolumes && CHOSEN]}
		aria-current={here(inVolumes, path === resolve('/'))}>{t('volumes.title')}</Button
	>
	<Button
		variant="ghost"
		size="sm"
		href={resolve('/search')}
		class={[path === resolve('/search') && CHOSEN]}
		aria-current={here(path === resolve('/search'))}
		{...tip(t('search.all'))}>{t('nav.search')}</Button
	>
	{#if serverCopy.on}
		<!-- The catalogue is searched on this app's own server. -->
		<Button
			variant="ghost"
			size="sm"
			href={resolve('/catalogue')}
			class={[path === resolve('/catalogue') && CHOSEN]}
			aria-current={here(path === resolve('/catalogue'))}>{t('nav.catalogue')}</Button
		>
	{/if}
</nav>
