<script lang="ts">
	// The tools over the open page, those that belong together in one box: what a drag does, what is drawn over the page,
	// how the picture is; and at the right, in view however narrow it is, how the page is read and what leaves the app.
	import type { Component, Snippet } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import { Button } from '@ui-kit/core/button';
	import * as Popover from '@ui-kit/core/popover';
	import { Slider } from '@ui-kit/core/slider';
	import * as ToggleGroup from '@ui-kit/core/toggle-group';
	import {
		Contrast,
		Crop,
		Download,
		Expand,
		Hand,
		Printer,
		SquareDashedMousePointer,
		type LucideProps,
	} from '@lucide/svelte';
	import type { Tool } from '@ra-atr/page-viewer';
	import { AS_IT_IS, MarksMenu, type Adjust, type Marks } from '@ra-atr/page-viewer/light';
	import { getLocale, t } from '#lib/i18n.svelte.ts';
	import { keyOf, PAGE_KEYS } from '#lib/keys.ts';
	import type { Volume } from '#lib/library/library.svelte.ts';
	import type { ImageDocument } from '#lib/types.ts';
	import { look } from './look.svelte.ts';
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
		onfullscreen,
		children,
	}: {
		volume: Volume;
		page: ImageDocument;
		/** What of the page's reading can be drawn over it. */
		has: ReadonlySet<Marks>;
		/** The kinds of block that the page has, and how many of each. */
		kinds: ReadonlyMap<string, number>;
		/** Cut and crop the page's scan; null while that cannot be done. */
		onarrange: (() => void) | null;
		onexport: () => void;
		/** Null where the browser has no full screen, as on an iPhone. */
		onfullscreen: (() => void) | null;
		/** Stands in the middle. */
		children?: Snippet;
	} = $props();

	const POINTERS: Readonly<Record<Tool, Component<LucideProps>>> = {
		hand: Hand,
		region: SquareDashedMousePointer,
	};
	/** Of the two that a drag can do, one button is enough where there is little room. */
	const narrow = new MediaQuery('max-width: 639px');
	const SLIDERS = ['brightness', 'contrast', 'saturation'] as const satisfies (keyof Adjust)[];
	const adjusted = $derived(SLIDERS.some((name) => look.adjust[name] !== 1));
</script>

<div
	class="border-sidebar-border bg-sidebar @container/tools flex h-11 w-full shrink-0 items-center gap-1 overflow-x-auto border-b px-2 sm:gap-2"
	role="toolbar"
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
	<ToolGroup label={t('tools.picture')}>
		<Popover.Root>
			<Popover.Trigger>
				{#snippet child({ props })}
					<Button
						{...props}
						variant={adjusted ? 'secondary' : 'ghost'}
						size="icon-sm"
						aria-label={t('tools.adjust')}
						data-tool="adjust"><Contrast /></Button
					>
				{/snippet}
			</Popover.Trigger>
			<Popover.Content
				align="start"
				class="flex max-h-(--bits-popover-content-available-height) w-72 flex-col gap-4 overflow-y-auto p-3"
				aria-label={t('tools.adjust')}
			>
				{#each SLIDERS as name (name)}
					{const label = $derived(t(`adjust.${name}`))}
					{const percent = $derived(`${Math.round(look.adjust[name] * 100)} %`)}
					<div class="flex flex-col gap-2 text-sm">
						<span class="flex justify-between"
							>{label}<span class="text-muted-foreground tabular-nums">{percent}</span></span
						>
						<Slider
							bind:value={look.adjust[name]}
							min={name === 'saturation' ? 0 : 0.2}
							max={name === 'contrast' ? 3 : name === 'brightness' ? 2.5 : 2}
							step={0.05}
							aria-label={label}
							aria-valuetext={percent}
						/>
					</div>
				{/each}
				<Button
					variant="secondary"
					size="sm"
					disabled={!adjusted}
					onclick={() => (look.adjust = { ...AS_IT_IS })}>{t('adjust.reset')}</Button
				>
			</Popover.Content>
		</Popover.Root>
		<ToolButton
			label={t('tools.arrange')}
			icon={Crop}
			key={PAGE_KEYS.arrange}
			disabled={!onarrange}
			onclick={() => onarrange?.()}
			data-tool="arrange"
		/>
	</ToolGroup>

	<div class="mx-auto">{@render children?.()}</div>

	<div class="bg-sidebar sticky right-0 -mr-2 flex h-full items-center gap-1 pr-2 sm:gap-2">
		<ToolGroup label={t('tools.view')} class="max-sm:hidden">
			{#if onfullscreen}
				<ToolButton
					label={t('tools.fullscreen')}
					icon={Expand}
					key={PAGE_KEYS.fullscreen}
					onclick={onfullscreen}
				/>
			{/if}
			<ToolButton
				label={t('tools.print')}
				icon={Printer}
				key={PAGE_KEYS.print}
				onclick={() => window.print()}
			/>
		</ToolGroup>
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
