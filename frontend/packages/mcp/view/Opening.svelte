<script lang="ts">
	// An opening in small: its two pages side by side as they lie on the scan, the one that is shown in a frame. A press on
	// the other shows that one. A page that was not read is an empty sheet.
	import type { Attachment } from 'svelte/attachments';
	import * as ToggleGroup from '@ui-kit/core/toggle-group';
	import type { ReadPage } from '../src/wire.ts';
	import type { PagePictures } from './page-pictures.svelte.ts';
	import { drawSmall } from './pictures.ts';
	import type { Words } from './words.ts';

	let {
		words,
		pages,
		pictures,
		open,
		onopen,
	}: {
		words: Words;
		pages: readonly ReadPage[];
		pictures: PagePictures;
		/** Which of them is shown. */
		open: number;
		onopen: (page: number) => void;
	} = $props();

	/** In the pixels of a dense screen: they are drawn half as large. */
	const HIGH = 64;

	const widthOf = ({ width, height }: ReadPage): number => Math.round((HIGH * width) / height);
	const nameOf = ({ side }: ReadPage): string => (side === 'left' ? words.left : words.right);

	const drawn =
		(address: string): Attachment<HTMLCanvasElement> =>
		(canvas) =>
			void drawSmall(canvas, address);
</script>

{#snippet small(page: number)}
	{const address = $derived(pictures.address(page))}
	<canvas
		class="bg-card block h-8 rounded-[2px]"
		width={widthOf(pages[page]!)}
		height={HIGH}
		{@attach address !== '' && drawn(address)}
	></canvas>
{/snippet}

{#if pages.length > 1}
	<ToggleGroup.Root
		label={words.sides}
		size="sm"
		class="h-10"
		bind:value={() => `${open}`, (chosen) => onopen(Number(chosen))}
		data-opening
	>
		{#each pages as page, i (i)}
			<ToggleGroup.Item
				value={`${i}`}
				class={['px-0.5', i !== open && 'opacity-60 hover:opacity-100']}
				aria-label={nameOf(page)}
				title={nameOf(page)}>{@render small(i)}</ToggleGroup.Item
			>
		{/each}
	</ToggleGroup.Root>
{:else}
	{const only = $derived(pages[0]!)}
	{const what = $derived(`${nameOf(only)}. ${words.notRead}`)}
	<span
		class={['flex items-center gap-1', only.side === 'right' && 'flex-row-reverse']}
		role="img"
		aria-label={what}
		title={what}
		data-opening
	>
		{@render small(0)}
		<span
			class="border-border h-8 rounded-[2px] border border-dashed"
			style:width={`${widthOf(only) / 2}px`}
		></span>
	</span>
{/if}
