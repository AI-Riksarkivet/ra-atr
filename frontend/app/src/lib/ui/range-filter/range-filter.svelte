<script lang="ts">
	// A range chosen over the spread of the values it is to hold: above the axis a bar for each of its steps, as high as
	// the values in it are many. The bars outside the range step back. What a bar stands for is said while it is pointed
	// at.
	import { Slider } from 'bits-ui';
	import { cn } from '@ui-kit/core/utils';
	import { tip } from '#lib/ui/tips/index.ts';
	import { countsOf, isOpen, type Range, type Scale } from './range.ts';

	let {
		label,
		about,
		values,
		scale,
		range,
		onRangeChange,
		say,
		sayEnd,
		sayCount,
		sayAt,
		class: className,
	}: {
		label: string;
		/** More of what the values are. */
		about?: string;
		values: readonly number[];
		scale: Scale;
		range: Range;
		onRangeChange: (range: Range) => void;
		/** The range in words. */
		say: (range: Range) => string;
		/** What each of its two ends is called. */
		sayEnd: (end: keyof Range) => string;
		/** How many values lie in a range, in words. */
		sayCount: (count: number, range: Range) => string;
		/** A value on the axis. With it there is room: the bars are higher, and the axis' ends have their figures. */
		sayAt?: ((value: number) => string) | undefined;
		class?: string;
	} = $props();

	/** The least part of the axis that a bar with a value in it takes, however many the others hold. */
	const LEAST = 0.08;

	const counts = $derived(countsOf(values, scale));
	const most = $derived(Math.max(1, ...counts));
	const ends = $derived([range.from ?? scale.from, range.to ?? scale.to]);

	const stepAt = (i: number): Range => ({
		from: scale.from + i * scale.step,
		to: scale.from + (i + 1) * scale.step,
	});
	const isIn = (i: number): boolean => {
		const middle = scale.from + (i + 0.5) * scale.step;
		return middle > ends[0]! && middle < ends[1]!;
	};

	/** The step that is pointed at, while no thumb is moved. */
	let pointed = $state<number | null>(null);

	function choose([from, to]: number[]): void {
		// A range holds one step at least.
		if (to! - from! < scale.step) return;
		onRangeChange({
			from: from! <= scale.from ? null : from!,
			to: to! >= scale.to ? null : to!,
		});
	}
</script>

<div class={cn('flex min-w-0 flex-col gap-1.5', className)} data-slot="range-filter">
	<div class="flex items-baseline justify-between gap-3 text-xs">
		<span {...tip(about)}>{label}</span>
		<span
			class={['truncate tabular-nums', isOpen(range) && 'text-muted-foreground']}
			data-slot="range-filter-said"
			>{pointed === null || pointed >= counts.length
				? say(range)
				: sayCount(counts[pointed]!, stepAt(pointed))}</span
		>
	</div>
	<!-- At the axis' ends half a thumb stands outside it. -->
	<div class="px-1.5 pb-1">
		<Slider.Root
			type="multiple"
			bind:value={() => ends, choose}
			min={scale.from}
			max={scale.to}
			step={scale.step}
			thumbPositioning="exact"
			class="relative flex w-full cursor-pointer touch-none flex-col select-none"
			onpointerdown={() => (pointed = null)}
			onpointerleave={() => (pointed = null)}
		>
			{#snippet children({ thumbs })}
				<span class={['flex gap-px', sayAt ? 'h-12' : 'h-7']} aria-hidden="true">
					{#each counts as count, i (i)}
						<span
							class="flex h-full min-w-0 flex-1 items-end justify-center"
							role="presentation"
							onpointerenter={({ buttons }) => {
								if (buttons === 0) pointed = i;
							}}
						>
							<span
								class={[
									'w-full max-w-6 rounded-t-[1px] transition-[height,background-color] duration-(--duration-fast) motion-reduce:transition-none',
									isIn(i)
										? 'bg-primary/55 forced-colors:bg-[CanvasText]'
										: 'bg-foreground/15 forced-colors:bg-[GrayText]',
								]}
								style:height="{count === 0 ? 0 : 100 * Math.max(LEAST, count / most)}%"
							></span>
						</span>
					{/each}
				</span>
				<span class="bg-control-hover relative h-0.5 w-full forced-colors:bg-[GrayText]">
					<Slider.Range class="bg-primary absolute h-full forced-colors:bg-[CanvasText]" />
				</span>
				{#each thumbs as index (index)}
					{const end = index === 0 ? 'from' : 'to'}
					<Slider.Thumb
						{index}
						aria-label="{label}: {sayEnd(end)}"
						{...tip(about)}
						aria-valuetext={say(range)}
						class="border-primary bg-background focus-visible:ring-ring bottom-[-5px] block size-3 rounded-full border-2 shadow-xs outline-none focus-visible:ring-2"
					/>
				{/each}
			{/snippet}
		</Slider.Root>
		{#if sayAt}
			<div
				class="text-muted-foreground flex justify-between pt-2 text-[0.7rem] leading-none tabular-nums"
				aria-hidden="true"
			>
				<span>{sayAt(scale.from)}</span><span>{sayAt(scale.to)}</span>
			</div>
		{/if}
	</div>
</div>
