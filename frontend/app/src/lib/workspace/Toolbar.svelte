<script lang="ts">
	// The tools over the open page, those that belong together in one box: what a drag does, what is drawn over the page,
	// how the picture is; and at the right, in view however narrow it is, how the page is read and what leaves the app.
	import type { Component, Snippet } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import { Button } from '@ui-kit/core/button';
	import * as ToggleGroup from '@ui-kit/core/toggle-group';
	import {
		Download,
		Hand,
		SquareDashedMousePointer,
		ZoomIn,
		type LucideProps,
	} from '@lucide/svelte';
	import type { Tool } from '@ra-atr/page-viewer';
	import { MarksMenu, type Marks } from '@ra-atr/page-viewer/light';
	import { getLocale, t } from '#lib/i18n.svelte.ts';
	import { keyOf, PAGE_KEYS } from '#lib/keys.ts';
	import type { Volume } from '#lib/library/library.svelte.ts';
	import type { ImageDocument } from '#lib/types.ts';
	import { CHOSEN } from '#lib/ui/chosen.ts';
	import { tip } from '#lib/ui/tips/index.ts';
	import type { Step } from './arrangeable.ts';
	import { look } from './look.svelte.ts';
	import PictureMenu from './PictureMenu.svelte';
	import ReadButton from './ReadButton.svelte';
	import ToolButton from './ToolButton.svelte';
	import ToolGroup from './ToolGroup.svelte';

	let {
		volume,
		page,
		has,
		kinds,
		onarrange,
		onexport,
		now,
	}: {
		volume: Volume;
		page: ImageDocument;
		/** What of the page's reading can be drawn over it. */
		has: ReadonlySet<Marks>;
		/** The kinds of block that the page has, and how many of each. */
		kinds: ReadonlyMap<string, number>;
		/** Cut, crop or turn the page's scan; null while that cannot be done. */
		onarrange: ((step: Step | 'any') => void) | null;
		onexport: () => void;
		/** What can be chosen about what a press or a drag on the page does now. */
		now?: Snippet;
	} = $props();

	const POINTERS: Readonly<Record<Tool, Component<LucideProps>>> = {
		hand: Hand,
		region: SquareDashedMousePointer,
	};
	/** Of the two that a drag can do, one button is enough where there is little room. */
	const narrow = new MediaQuery('max-width: 639px');
</script>

<div
	class="sheet @container/tools m-1.5 mb-0 flex h-11 shrink-0 items-center gap-1 px-2 sm:gap-2"
	role="toolbar"
	data-glide
	aria-label={t('tools.label')}
	data-print="hide"
>
	<ToolGroup>
		{#if narrow.current}
			<ToolButton
				label={t('tools.region')}
				icon={POINTERS.region}
				key={PAGE_KEYS.region}
				pressed={look.tool === 'region'}
				onclick={() => (look.tool = look.tool === 'region' ? 'hand' : 'region')}
				data-tool="region"
			/>
		{:else}
			<ToggleGroup.Root
				bind:value={() => look.tool, (tool) => (look.tool = tool as Tool)}
				label={t('tools.pointer')}
				size="sm"
				class="bg-transparent p-0"
			>
				{#each Object.entries(POINTERS) as [tool, Icon] (tool)}
					<ToggleGroup.Item
						value={tool}
						aria-label={t(`tools.${tool as Tool}`)}
						aria-keyshortcuts={keyOf(PAGE_KEYS[tool as Tool])}
						class="hover:bg-control w-7 px-0 data-[state=on]:bg-transparent"
						data-tool={tool}><Icon class="size-4" /></ToggleGroup.Item
					>
				{/each}
			</ToggleGroup.Root>
		{/if}
	</ToolGroup>
	<ToolGroup>
		<Button
			variant="ghost"
			size="sm"
			class={['@max-3xl/tools:px-1.5', look.lens && CHOSEN]}
			aria-pressed={look.lens}
			aria-keyshortcuts={keyOf(PAGE_KEYS.lens)}
			{...tip(t('tools.lens.about'))}
			onclick={() => (look.lens = !look.lens)}
			data-tool="lens"
		>
			<ZoomIn data-icon="inline-start" /><span class="@max-3xl/tools:sr-only"
				>{t('tools.lens')}</span
			>
		</Button>
	</ToolGroup>
	<ToolGroup>
		<MarksMenu
			locale={getLocale()}
			marks={look.marks}
			{has}
			found={kinds}
			keys={{
				regions: keyOf(PAGE_KEYS.regions),
				lines: keyOf(PAGE_KEYS.lines),
				words: keyOf(PAGE_KEYS.words),
				attention: keyOf(PAGE_KEYS.attention),
			}}
			bind:look={() => look.markLook, (to) => (look.markLook = to)}
			bind:own={() => look.ownColours, (own) => (look.ownColours = own)}
			onturn={(one) => look.turn(one)}
		/>
	</ToolGroup>
	<ToolGroup><PictureMenu {page} {onarrange} /></ToolGroup>
	{@render now?.()}

	<div class="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">
		<ReadButton {volume} {page} />
		<Button
			variant="secondary"
			class="@max-4xl/tools:w-8 @max-4xl/tools:px-0!"
			onclick={onexport}
			data-action="export"
		>
			<Download data-icon="inline-start" /><span class="@max-4xl/tools:sr-only">{t('export')}</span>
		</Button>
	</div>
</div>
