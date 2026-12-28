<script lang="ts">
	// The comparison with the window to itself, and the screen where the browser lets it: a cut of the page stands over
	// every line that differs, and in place of the page there is a map of it. Not every model says where its lines stand:
	// where nothing could be marked on a map, the page itself is there, to see for oneself which of the two is right.
	import type { Snippet } from 'svelte';
	import { t } from '#lib/i18n.svelte.ts';
	import { Panes } from '#lib/ui/panes/index.ts';
	import CompareMap from './CompareMap.svelte';
	import { comparing } from './comparing.svelte.ts';
	import type { TextView } from './text-view.svelte.ts';

	let {
		view,
		picture,
		stacked,
		children,
	}: {
		view: TextView;
		/** The page. */
		picture: Snippet;
		/** The map or the page stands over the texts: beside them there is no room for it. */
		stacked: boolean;
		/** The two texts. */
		children: Snippet;
	} = $props();

	let hadPlaces = true;
	/**
	 * Whether there is room for a map only, not for the page. A page with one text, or whose other text is still being
	 * fetched, is laid out as the one before it: nothing moves under the mouse of somebody who turns the pages.
	 */
	const isMapped = $derived.by(() => {
		if (view.compared) hadPlaces = view.compared.cuts.length > 0;
		return hadPlaces;
	});

	$effect(() => {
		const root = document.documentElement;
		// The app may have the screen already.
		const isFree = document.fullscreenEnabled && !document.fullscreenElement;
		/** Whether the screen was given for this. */
		const given =
			isFree &&
			root.requestFullscreen().then(
				() => true,
				() => false,
			);
		// The browser takes it back for Escape, and does not say that this was pressed. In a line that is being corrected
		// the key means that one: the texts keep the window till it is pressed again.
		const onchange = (): void => {
			if (!document.fullscreenElement && view.editing === null) comparing.fill(false);
		};
		document.addEventListener('fullscreenchange', onchange);
		return async () => {
			document.removeEventListener('fullscreenchange', onchange);
			// The person has gone elsewhere: to the gallery, or to another volume.
			comparing.fill(false);
			if ((await given) && document.fullscreenElement) await document.exitFullscreen();
		};
	});
</script>

{#snippet map()}<CompareMap {view} />{/snippet}

<div class="bg-background min-h-0 flex-1 md:p-1.5" data-compare-full>
	<Panes
		name="ra-atr-panes-{isMapped ? 'map' : 'compared'}{stacked ? '-stacked' : ''}"
		{stacked}
		least={stacked ? 240 : 420}
		before={isMapped
			? {
					content: comparing.otherOf(view.page) ? map : picture,
					show: t('compare.map.show'),
					...(stacked
						? { usual: ({ height }) => height / 4, least: 96, label: t('compare.map.height') }
						: {
								usual: ({ width }) => Math.min(0.28 * width, 440),
								least: 112,
								label: t('compare.map.width'),
							}),
				}
			: {
					content: picture,
					show: t('panes.page.show'),
					...(stacked
						? { usual: ({ height }) => 0.4 * height, least: 96, label: t('panes.page.height') }
						: { usual: ({ width }) => width / 2, least: 240, label: t('panes.page.width') }),
				}}
		after={null}
		wording={{ size: (n) => t('panes.pixels', { n }), shut: t('panes.shut') }}
	>
		{@render children()}
	</Panes>
</div>
