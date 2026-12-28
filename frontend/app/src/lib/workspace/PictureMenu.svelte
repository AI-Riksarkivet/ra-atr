<script lang="ts">
	// The page's picture, all in one place: how light it is shown, and how its scan is made into pages. Each says what it
	// is and what it does: not everybody knows what a gutter is.
	import type { Component } from 'svelte';
	import { Button } from '@ui-kit/core/button';
	import { Kbd } from '@ui-kit/core/kbd';
	import * as Popover from '@ui-kit/core/popover';
	import { Slider } from '@ui-kit/core/slider';
	import {
		BookOpen,
		Check,
		ChevronDown,
		Crop,
		Image,
		RotateCw,
		type LucideProps,
	} from '@lucide/svelte';
	import { arrangementOf } from '@ra-atr/document';
	import { AS_IT_IS, pressed, type Adjust } from '@ra-atr/page-viewer/light';
	import { t } from '#lib/i18n.svelte.ts';
	import { keyOf, PAGE_KEYS } from '#lib/keys.ts';
	import { library } from '#lib/library/library.svelte.ts';
	import type { ImageDocument } from '#lib/types.ts';
	import type { Step } from './arrangeable.ts';
	import { look } from './look.svelte.ts';

	let {
		page,
		onarrange,
	}: {
		page: ImageDocument;
		/** Go on with the page's scan, at this step; null while that cannot be done. */
		onarrange: ((step: Step | 'any') => void) | null;
	} = $props();

	const SLIDERS = ['brightness', 'contrast', 'saturation'] as const satisfies (keyof Adjust)[];
	const isAdjusted = $derived(SLIDERS.some((name) => look.adjust[name] !== 1));

	const STEPS: Readonly<Record<Step, Component<LucideProps>>> = {
		pages: BookOpen,
		crop: Crop,
		turn: RotateCw,
	};
	const now = $derived(arrangementOf(library.pagesBeside(page).flatMap(({ part }) => part ?? [])));
	const isDone = (step: Step): boolean => (step === 'turn' ? now.turn !== 0 : now.as === step);

	let isOpen = $state(false);
	function go(step: Step | 'any'): void {
		if (!onarrange) return;
		isOpen = false;
		onarrange(step);
	}
</script>

<Popover.Root bind:open={isOpen}>
	<Popover.Trigger>
		{#snippet child({ props })}
			<Button
				{...props}
				variant={isAdjusted ? 'secondary' : 'ghost'}
				size="sm"
				class="@max-3xl/tools:px-1.5"
				{...{ 'aria-description': t('tools.picture.about') }}
				data-tool="picture"
			>
				<Image data-icon="inline-start" /><span class="@max-3xl/tools:sr-only"
					>{t('tools.picture')}</span
				>
				<ChevronDown data-icon="inline-end" class="text-muted-foreground" />
			</Button>
		{/snippet}
	</Popover.Trigger>
	<Popover.Content
		align="start"
		class="max-h-(--bits-popover-content-available-height) w-88 overflow-y-auto text-sm"
		aria-label={t('tools.picture')}
		onkeydown={(e) => {
			if (pressed(e, PAGE_KEYS.arrange)) go('any');
		}}
		data-picture-menu
	>
		<section class="flex flex-col px-3 pt-1.5 pb-3">
			<div class="flex h-7 items-center justify-between">
				<h3 class="text-muted-foreground text-xs">{t('tools.adjust')}</h3>
				<Button
					variant="ghost"
					size="xs"
					class={['-mr-2', !isAdjusted && 'invisible']}
					onclick={() => (look.adjust = { ...AS_IT_IS })}
					data-action="as-it-is">{t('adjust.reset')}</Button
				>
			</div>
			{#each SLIDERS as name (name)}
				{const label = $derived(t(`adjust.${name}`))}
				{const percent = $derived(`${Math.round(look.adjust[name] * 100)} %`)}
				<div class="grid h-8 grid-cols-[5.5rem_1fr_3rem] items-center gap-3">
					{label}
					<Slider
						bind:value={look.adjust[name]}
						min={name === 'saturation' ? 0 : 0.2}
						max={name === 'contrast' ? 3 : name === 'brightness' ? 2.5 : 2}
						step={0.05}
						aria-label={label}
						aria-valuetext={percent}
					/>
					<span class="text-muted-foreground text-right text-xs tabular-nums">{percent}</span>
				</div>
			{/each}
			<p class="text-muted-foreground mt-1 text-xs text-pretty">{t('adjust.about')}</p>
		</section>
		<section class="border-border border-t p-1.5">
			<div class="flex h-7 items-center justify-between px-1.5">
				<h3 class="text-muted-foreground text-xs">{t('tools.arrange')}</h3>
				<Kbd aria-hidden="true">{keyOf(PAGE_KEYS.arrange)}</Kbd>
			</div>
			{#each Object.entries(STEPS) as [step, Icon] (step)}
				<button
					type="button"
					disabled={!onarrange}
					class="hover:bg-control focus-visible:ring-ring flex w-full items-start gap-3 rounded-md px-1.5 py-2 text-left transition-colors duration-(--duration-fast) outline-none focus-visible:ring-2 disabled:pointer-events-none disabled:opacity-50"
					onclick={() => go(step as Step)}
					data-step={step}
				>
					<Icon class="text-muted-foreground mt-0.5 size-4 shrink-0" />
					<span class="flex min-w-0 flex-1 flex-col gap-0.5">
						<span class="flex items-center gap-1.5 font-medium"
							>{t(`scan.as.${step as Step}`)}{#if isDone(step as Step)}<Check
									class="text-primary size-4"
									aria-label={t('scan.as.done')}
								/>{/if}</span
						>
						<span class="text-muted-foreground text-xs text-pretty"
							>{t(`scan.as.${step as Step}.about`)}</span
						>
					</span>
				</button>
			{/each}
			<p class="text-muted-foreground px-1.5 pt-1.5 pb-1 text-xs text-pretty">
				{t(onarrange ? 'scan.files' : 'scan.wait')}
			</p>
		</section>
	</Popover.Content>
</Popover.Root>
