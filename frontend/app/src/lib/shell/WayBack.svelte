<script lang="ts">
	// The way back to a search that has led to a page, or from a search to where the person was before it. It stands by
	// itself, beside the parts of the app: the path says where a page belongs, however the person came to it.
	import { afterNavigate } from '$app/navigation';
	import { page as visited } from '$app/state';
	import { resolve } from '$app/paths';
	import { ArrowLeft } from '@lucide/svelte';
	import { Button } from '@ui-kit/core/button';
	import { pagePath, volumePath } from '#lib/addresses.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import { library, titleOf } from '#lib/library/library.svelte.ts';
	import { opened, pageCalled } from '#lib/opened.ts';
	import { numberOf } from '#lib/scans/pages.ts';

	const isIn = (path: '/' | '/volumes' | '/catalogue' | '/search'): boolean =>
		visited.url.pathname === resolve(path);
	/** The volume that a search has led to, until the person has been among the volumes again. */
	let fromSearch = $state<string | null>(null);
	const isFound = $derived(fromSearch !== null && fromSearch === opened.volume?.id);

	/** Where the person was when they went to the search. */
	let left = $state.raw<URL | null>(null);
	const before = $derived.by(() => {
		if (!left || !isIn('/search')) return null;
		const its = library.volume(left.searchParams.get('volume') ?? '');
		return its ? { volume: its, page: pageCalled(its, left.searchParams.get('page')) } : null;
	});

	afterNavigate((visit) => {
		if (isIn('/') || isIn('/volumes') || isIn('/catalogue')) fromSearch = null;
		if (isIn('/search')) left = visit.from?.url ?? null;
		if (visit.from?.url.pathname !== resolve('/search') || !opened.volumeId) return;
		// Who goes back in the browser comes to where they were before they searched.
		const isBack = visit.type === 'popstate' && visit.delta < 0;
		fromSearch = isBack ? null : opened.volumeId;
	});
</script>

{#if isFound}
	<Button
		variant="secondary"
		size="sm"
		href={resolve('/search')}
		class="shrink-0"
		data-action="back-to-found"><ArrowLeft data-icon="inline-start" />{t('trail.found')}</Button
	>
{:else if before}
	<Button
		variant="secondary"
		size="sm"
		href={resolve(before.page ? pagePath(before.page) : volumePath(before.volume.id))}
		class="max-w-80 shrink-0"
		data-action="back-to-place"
		><ArrowLeft data-icon="inline-start" /><span class="truncate">{before.page
				? t('trail.back.page', { n: numberOf(before.page) })
				: t('trail.back.volume', { name: titleOf(before.volume) })}</span></Button
	>
{/if}
