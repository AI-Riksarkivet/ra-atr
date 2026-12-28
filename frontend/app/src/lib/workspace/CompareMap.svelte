<script lang="ts">
	// The page beside its two texts, small, as a map of where these differ: every cut that stands in the list is marked on
	// it, and what the list has in view is bright. A press goes to the line that is there, or to a difference close by.
	import { boundsOf } from '@ra-atr/document';
	import { cssFilter } from '@ra-atr/page-viewer/light';
	import { t } from '#lib/i18n.svelte.ts';
	import type { Rect } from '#lib/types.ts';
	import { cutNear, type Pair } from './compared-page.svelte.ts';
	import { look } from './look.svelte.ts';
	import type { TextView } from './text-view.svelte.ts';

	let { view }: { view: TextView } = $props();

	const page = $derived(view.page);
	const { width, height } = $derived(page.imageSize ?? { width: 1, height: 1 });
	const cuts = $derived(view.compared?.cuts ?? []);
	const placeOf = (id: string | null): Rect | undefined =>
		cuts.find(({ pair }) => pair.id === id)?.place;
	const chosen = $derived(placeOf(view.chosenPair));
	const pointed = $derived(placeOf(view.pointedPair));

	/** Where the lines stand that the list has in view, block by block; none while it shows all that it has. */
	const inView = $derived.by((): Rect[] => {
		const shown = view.compared?.rows.flatMap((row) => (row.kind === 'pair' ? row.pair.id : []));
		if (!shown || shown.every((id) => view.inView.has(id))) return [];
		const seen = cuts.filter(({ pair }) => view.inView.has(pair.id));
		return [...Map.groupBy(seen, ({ pair }) => pair.group)].flatMap(
			([, own]) => boundsOf(own.map(({ place }) => place)) ?? [],
		);
	});
	/** All of the page but that. */
	const rest = $derived(
		[{ x: 0, y: 0, w: width, h: height }, ...inView]
			.map(({ x, y, w, h }) => `M${x} ${y}h${w}v${h}h${-w}z`)
			.join(''),
	);

	let [across, down] = $state([0, 0]);
	/** How far a frame stands off from the line in it, which it would hide otherwise: a line is a few pixels high here. */
	const OFF = 2;
	const frameRound = ({ x, y, w, h }: Rect): Rect => {
		const off = OFF / (Math.min(across / width, down / height) || 1);
		return { x: x - off, y: y - off, w: w + 2 * off, h: h + 2 * off };
	};

	let map = $state<SVGSVGElement>();
	function pairAt({ clientX, clientY }: MouseEvent): Pair | null {
		const onScreen = map?.getScreenCTM();
		if (!onScreen) return null;
		const at = new DOMPoint(clientX, clientY).matrixTransform(onScreen.inverse());
		return cutNear(cuts, at, onScreen.a)?.pair ?? null;
	}
</script>

{#snippet box({ x, y, w, h }: Rect, look: string)}
	<rect {x} {y} width={w} height={h} class={look} vector-effect="non-scaling-stroke" />
{/snippet}

<section
	class="border-border bg-card flex h-full flex-col gap-1.5 overflow-hidden border p-2 md:rounded-lg"
	aria-label={t('compare.map')}
	data-compare-map
>
	<p
		class={['text-muted-foreground px-1 text-xs font-medium', !view.compared?.count && 'invisible']}
		aria-hidden="true"
	>
		{t('compare.map')}
	</p>
	<!-- What it does the list does too, and there also with the keys. -->
	<div class="min-h-0 flex-1" bind:clientWidth={across} bind:clientHeight={down}>
		<svg
			class={['size-full', view.pointedPair && 'cursor-pointer']}
			viewBox="0 0 {width} {height}"
			preserveAspectRatio="xMidYMin"
			role="presentation"
			bind:this={map}
			onpointermove={(e) => view.pointAt(pairAt(e))}
			onpointerleave={() => view.pointAt(null)}
			onclick={(e) => {
				const pair = pairAt(e);
				if (pair) view.choosePair(pair);
			}}
		>
			{#if page.imageUrl}
				<image href={page.imageUrl} {width} {height} style:filter={cssFilter(look.adjust)} />
			{/if}
			{#if inView.length > 0}<path d={rest} fill-rule="evenodd" class="fill-card/60" />{/if}
			{#each cuts as { pair, place, words } (pair.id)}
				{#if !pair.isSame}
					{@render box(place, 'fill-highlight/25')}
					{#each words as word, i (i)}
						{@render box(word, 'fill-highlight/35 stroke-highlight stroke-[1.5]')}
					{/each}
				{/if}
			{/each}
			{#if pointed}{@render box(frameRound(pointed), 'fill-none stroke-primary/70 stroke-1')}{/if}
			{#if chosen}{@render box(frameRound(chosen), 'fill-none stroke-primary stroke-2')}{/if}
		</svg>
	</div>
</section>
