<script lang="ts">
	// The writing that is being corrected, cut out of the page's picture right above its field: the line, or of a table's
	// row the cell. The word that the person is at is lit in it, as on the page. Where there is not room for all of it at a
	// size that can be read, it moves along with that word. Between two texts it shows what is written where they differ.
	import { boundsOf, cellOfWords, placeBetween, placeOfLine } from '@ra-atr/document';
	import { cssFilter } from '@ra-atr/page-viewer/light';
	import { t } from '#lib/i18n.svelte.ts';
	import type { Line, Rect } from '#lib/types.ts';
	import { cutRound, zoomIn } from './line-cut.ts';
	import { look } from './look.svelte.ts';
	import type { TextView } from './text-view.svelte.ts';

	let {
		view,
		line,
		place: known,
		found = [],
		among = 0,
		atEnd = false,
	}: {
		view: TextView;
		line: Line;
		/** Where it stands, for one that is not a line of the page's. */
		place?: Rect;
		/** Places in it that are marked as with a highlighter. */
		found?: readonly Rect[];
		/** How wide the widest is of the lines that stand under each other: all of them are shown to one scale. */
		among?: number;
		/** Where it is narrower than its place, it stands at the end of that. */
		atEnd?: boolean;
	} = $props();

	const page = $derived(view.page);
	const cell = $derived(
		view.focus.chosenCell?.line === line.id ? view.focus.chosenCell.cell : null,
	);
	const words = $derived((line.words ?? []).map(({ bbox }) => bbox));
	/**
	 * Of a cell with nothing in it nobody knows more than its row, and a line that only a person has written is looked for
	 * between the two beside it.
	 */
	const place = $derived.by((): Rect | null => {
		if (known) return known;
		const group = view.groupOf(line.id);
		if (!group) return null;
		const cells = cell === null ? [] : cellOfWords(line.text);
		const own = cell === null ? [] : words.filter(({ w }, i) => w > 0 && cells[i] === cell);
		const isAlone = group.lineIds.length === 1;
		return (
			boundsOf(own) ??
			placeOfLine(line, group) ??
			placeBetween(page, group, line.id) ??
			(isAlone && group.rect ? group.rect : null)
		);
	});
	const high = $derived(view.textHeight ?? place?.h ?? 1);

	const cut = $derived(
		place && page.imageUrl && page.imageSize ? cutRound(place, high, page.imageSize) : null,
	);
	/** The word that the person is at, where it has a place. */
	const lit = $derived.by((): Rect | null => {
		const { chosenWord } = view.focus;
		const at = chosenWord?.line === line.id ? words[chosenWord.word] : undefined;
		return at && at.w > 0 ? at : null;
	});
	/** What is seen of it where there is not room for all. */
	const shown = $derived(lit ?? found[0]);

	/**
	 * The picture is unpacked beside the page's own drawing, which would wait for it otherwise: 0.2 s for a large scan.
	 * Svelte's types do not know the attribute on a picture in an SVG.
	 */
	const ASIDE = { decoding: 'async' };

	let width = $state(0);
	let frame = $state<HTMLElement>();
	const zoom = $derived(cut ? zoomIn({ ...cut, w: Math.max(cut.w, among) }, high, width) : 1);

	$effect(() => {
		if (!frame || !cut || !shown) return;
		frame.scrollTo({
			left: (shown.x + shown.w / 2 - cut.x) * zoom - frame.clientWidth / 2,
			top: (shown.y + shown.h / 2 - cut.y) * zoom - frame.clientHeight / 2,
			// It moves along with the word, and is where it should be to begin with.
			behavior: lit ? 'auto' : 'instant',
		});
	});
</script>

<!-- The rows are as wide as what is in them asks for, and this asks for nothing. The keyboard stays in the field. -->
<div
	class="[contain:inline-size]"
	bind:clientWidth={width}
	role="presentation"
	onmousedown={(e) => e.preventDefault()}
>
	{#if cut}
		<!-- Not to be moved by hand, or it would have to be a stop for the Tab key: it goes along with the field. -->
		<div
			class={[
				'ring-border max-h-24 w-fit max-w-full overflow-hidden rounded-sm ring-1 motion-safe:scroll-smooth',
				atEnd && 'ml-auto',
			]}
			role="img"
			aria-label={t(cell === null ? 'line.picture' : 'cell.picture')}
			data-line-picture
			bind:this={frame}
		>
			<svg
				class="block"
				width={cut.w * zoom}
				height={cut.h * zoom}
				viewBox="{cut.x} {cut.y} {cut.w} {cut.h}"
			>
				<image
					{...ASIDE}
					href={page.imageUrl}
					width={page.imageSize!.width}
					height={page.imageSize!.height}
					style:filter={cssFilter(look.adjust)}
				/>
				{#each found as { x, y, w, h }, i (i)}
					<rect
						{x}
						{y}
						width={w}
						height={h}
						class="fill-highlight/20 stroke-highlight stroke-2"
						vector-effect="non-scaling-stroke"
					/>
				{/each}
				{#if lit}
					<rect
						x={lit.x}
						y={lit.y}
						width={lit.w}
						height={lit.h}
						class="fill-[#3b82f6]/20 stroke-[#3b82f6]"
						vector-effect="non-scaling-stroke"
					/>
				{/if}
			</svg>
		</div>
	{/if}
</div>
