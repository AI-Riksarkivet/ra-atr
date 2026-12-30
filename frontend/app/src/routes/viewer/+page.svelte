<script lang="ts">
	// A volume: its pages side by side, or one of them open. The address says which.
	import { untrack } from 'svelte';
	import { resolve } from '$app/paths';
	import { Button } from '@ui-kit/core/button';
	import * as Empty from '@ui-kit/core/empty';
	import { Spinner } from '@ui-kit/core/spinner';
	import { pictureIdIn } from '@ra-atr/reading';
	import { volumePath } from '#lib/addresses.ts';
	import { amountOf } from '#lib/amounts.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import { EXAMPLES_ID } from '#lib/library/examples.ts';
	import { library, titleOf } from '#lib/library/library.svelte.ts';
	import { mayOpenLater, openArchive, whyNotOpened } from '#lib/library/open-archive.ts';
	import { opened } from '#lib/opened.ts';
	import { byScan, numberOf } from '#lib/scans/pages.ts';
	import { suggestions } from '#lib/tagger/suggestions.svelte.ts';
	import DriftingInk from '#lib/shell/DriftingInk.svelte';
	import PageTitle from '#lib/shell/PageTitle.svelte';
	import Gallery from '#lib/workspace/Gallery.svelte';
	import PageView from '#lib/workspace/PageView.svelte';
	import { PLATE } from '#lib/ui/plate.ts';
	import WaitButton from '#lib/ui/WaitButton.svelte';

	const volume = $derived(opened.volume);
	const page = $derived(opened.page);

	interface Known {
		id: string;
		/** It is here, or was. */
		wasHere?: boolean;
		/** Why it could not be opened. */
		failed?: string;
		later?: boolean;
	}

	/** The volume of the last address. */
	let known = $state.raw<Known | null>(null);
	let trying = $state(false);

	/** `from`: the manifest of a library's volume, whose id alone leads nowhere. */
	async function open(id: string, from = id): Promise<void> {
		trying = true;
		try {
			await openArchive(from);
			known = { id, wasHere: true };
		} catch (error) {
			known = { id, failed: whyNotOpened(error), later: mayOpenLater(error) };
		} finally {
			trying = false;
		}
	}

	/** Whose volume a link leads to that is not here. Anybody can have written it: the person says whether to ask there. */
	const linked = $derived(volume || !opened.manifest ? null : new URL(opened.manifest).host);

	// A link to a volume of the archive's opens it, in a browser that has never seen it. One that has been here and was
	// removed, which can be done in another window, does not come back by itself.
	$effect(() => {
		const { volumeId: id } = opened;
		if (!library.restored || !id) return;
		untrack(() => {
			if (known?.id === id) return;
			if (volume || !pictureIdIn(id)) known = { id, wasHere: !!volume };
			else void open(id);
		});
	});

	$effect(() => {
		const open = volume;
		if (open) untrack(() => void suggestions.restore(open));
	});

	const coming = $derived.by(() => {
		const { volumeId: id } = opened;
		if (!library.restored) return true;
		if (id === EXAMPLES_ID) return library.examplesComing;
		return !!id && !!pictureIdIn(id) && known?.id !== id;
	});
</script>

<PageTitle
	of={[opened.page && t('page.number', { n: numberOf(opened.page) }), volume && titleOf(volume)]}
/>

{#if volume && page}
	<PageView {volume} {page} />
{:else if volume && opened.pageName !== null}
	<Empty.Root class="flex-1">
		<Empty.Header>
			<Empty.Title>{t('page.notHere', { n: opened.pageName })}</Empty.Title>
			<Empty.Description
				>{t('page.notHere.why', {
					pages: amountOf('pages', byScan(volume.pages).length),
				})}</Empty.Description
			>
		</Empty.Header>
		<Empty.Content>
			<Button href={resolve(volumePath(volume.id))}>{t('page.notHere.go')}</Button>
		</Empty.Content>
	</Empty.Root>
{:else if volume}
	{#key volume.id}<Gallery {volume} />{/key}
{:else if coming}
	<div class="flex flex-1 items-center justify-center">
		<Spinner size="lg" label={t('volume.opening')} showLabel />
	</div>
{:else}
	<div class="relative flex min-h-0 min-w-0 flex-1 overflow-hidden">
		<DriftingInk />
		<Empty.Root class={[PLATE, 'my-auto']}>
			<Empty.Header>
				{#if linked && !known?.failed && !known?.wasHere}
					<Empty.Title class="break-all">{t('volume.linked', { host: linked })}</Empty.Title>
					<Empty.Description>{t('volume.linked.why')}</Empty.Description>
				{:else}
					<Empty.Title>{t('volume.notHere')}</Empty.Title>
					<Empty.Description>{known?.failed ?? t('volume.notHere.why')}</Empty.Description>
				{/if}
			</Empty.Header>
			<Empty.Content>
				{const isOffered = $derived(linked !== null && !known?.failed)}
				{#if known && (isOffered || known.later)}
					<WaitButton
						isWaiting={trying}
						waits={t('volume.opening.short')}
						onclick={() => known && open(known.id, opened.manifest ?? undefined)}
						data-action="open-again">{t(isOffered ? 'volume.linked.open' : 'tryAgain')}</WaitButton
					>
				{/if}
				<Button
					href={resolve('/volumes')}
					variant={isOffered || known?.later ? 'secondary' : 'default'}
					>{t('volume.notHere.go')}</Button
				>
			</Empty.Content>
		</Empty.Root>
	</div>
{/if}
