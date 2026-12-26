<script lang="ts">
	// A canvas's performance readout (`perf.ts`, #51): a small chip in a corner of the canvas with the rate and the
	// median CPU time of a frame, which opens the whole reading and "Copy readings"; Alt and a click on the chip copies the
	// readings with the panel left shut, so taking a reading draws nothing over the canvas. It exists only while `perf=1` is on: a
	// canvas renders it only when it holds a meter. The meter is read four times a second while it is shown. A press on
	// it stays its own: the canvas under it (a time strip seeks on a press) never sees it.
	import { Button } from '@ui-kit/core/button';
	import { ChipButton } from '@ui-kit/core/chip';
	import * as Popover from '@ui-kit/core/popover';
	import { Textarea } from '@ui-kit/core/textarea';
	import { pageReadings, type CanvasReading, type FrameMeter } from './perf.ts';
	import type { Distribution } from './perf-stats.ts';

	let {
		meter,
		class: className,
		within = null,
	}: {
		meter: FrameMeter;
		class?: string;
		/** The box the panel stays inside, its own canvas's, so it covers no readout of a canvas beside it (the time
		 *  strip's, under the picture's); the window when none is given. */
		within?: Element | null;
	} = $props();

	let reading = $state.raw<CanvasReading | null>(null);
	let told = $state<string | null>(null);
	/** The readings as text, shown to copy by hand where the clipboard refused them. */
	let byHand = $state<string | null>(null);
	/** Whether the chip says, for a moment, that the readings were copied from it. */
	let copied = $state(false);

	$effect(() => {
		const source = meter;
		const read = () => (reading = source.reading());
		read();
		const timer = setInterval(read, 250);
		return () => clearInterval(timer);
	});

	const ABOUT =
		'Performance readout. This canvas draws on demand, not continuously: frames a second is the rate while frames are being drawn, and an idle canvas shows none (not zero, not sixty). Every canvas reports the same phases of a frame: wait (from the request to the work beginning), prepare (the app’s CPU work), upload (every write to the GPU, with its calls and bytes), encode (building the commands, to their submission), GPU (the GPU’s own time, where the adapter gives it) and done (from the submission to the GPU reporting the work finished: a latency bound, with a floor of a few milliseconds). CPU is prepare, upload and encode together; a frame whose CPU is over 16.7 ms is a stall.';

	const ms = (value: number): string => value.toFixed(value < 10 ? 2 : 1);
	const spread = (d: Distribution): string =>
		`${ms(d.median)} / ${ms(d.p95)} / ${ms(d.p99)} / ${ms(d.max)}`;
	const bytes = (value: number): string =>
		value < 1024
			? `${value} B`
			: value < 2 ** 20
				? `${(value / 1024).toFixed(1)} KiB`
				: `${(value / 2 ** 20).toFixed(1)} MiB`;

	const chip = $derived.by(() => {
		if (copied) return 'perf · readings copied';
		if (reading === null || reading.frames === 0) return 'perf · no frames yet';
		const rate = reading.rate === null ? 'idle' : `${Math.round(reading.rate)}/s`;
		const median = reading.cpuMs ? `${ms(reading.cpuMs.median)} ms` : '…';
		return `perf · ${rate} · ${median}`;
	});

	async function copy(): Promise<void> {
		const text = JSON.stringify(pageReadings(), null, 2);
		try {
			await navigator.clipboard.writeText(text);
			told = 'Copied the readings of every canvas on the page.';
			byHand = null;
		} catch {
			told = 'The readings could not be copied here: select them below and copy them by hand.';
			byHand = text;
		}
	}

	/** Alt and a click on the chip: the readings are copied and the panel stays shut. */
	function copyFromChip(e: MouseEvent): void {
		if (!e.altKey) return;
		e.preventDefault();
		void copy().then(() => {
			if (byHand !== null) return;
			copied = true;
			setTimeout(() => (copied = false), 1500);
		});
	}
</script>

<Popover.Root>
	<!-- The chip is the package's ChipButton; the trigger gives it the popover's props, its own handlers merged in. -->
	<Popover.Trigger
		title={`${ABOUT} Alt and a click copies the readings without opening this.`}
		onclick={copyFromChip}
		onpointerdown={(e: PointerEvent) => e.stopPropagation()}
		data-testid="perf-readout"
		data-canvas={meter.name}
		data-frames={reading?.frames ?? 0}
		data-rebuilds={reading?.rebuilds ?? undefined}
	>
		{#snippet child({ props })}
			<ChipButton
				{...props}
				label={chip}
				class={['font-mono text-[10px] leading-4 tabular-nums', className]}
			/>
		{/snippet}
	</Popover.Trigger>
	<!-- Beside its chip, inside its own canvas's box where it is given one, and never taller than the room it has there,
	     scrolling within it. -->
	<Popover.Content
		side="left"
		align="start"
		collisionBoundary={within ?? undefined}
		class="flex max-h-(--bits-floating-available-height) w-80 max-w-(--bits-floating-available-width) flex-col gap-2 overflow-y-auto p-3 text-xs"
		data-testid="perf-panel"
	>
		<h3 class="text-sm font-medium">Performance: {meter.name}</h3>
		<p class="text-muted-foreground">{ABOUT}</p>
		{#if reading}
			<dl class="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 tabular-nums">
				<dt class="text-muted-foreground">Frames a second</dt>
				<dd>
					{reading.rate === null ? 'idle (no frames now)' : Math.round(reading.rate)}
					<span class="text-muted-foreground">({reading.frames} frames in all)</span>
				</dd>
				{#if reading.rebuilds !== null}
					<dt class="text-muted-foreground">Rebuilt</dt>
					<dd>
						{reading.rebuilds}
						<span class="text-muted-foreground">frames built their geometry again</span>
					</dd>
				{/if}
				<dt class="text-muted-foreground">CPU, ms</dt>
				<dd>
					{#if reading.cpuMs}
						{spread(reading.cpuMs)}
						<span class="text-muted-foreground"
							>median / p95 / p99 / max, last {reading.cpuMs.count}</span
						>
					{:else}
						no frames yet
					{/if}
				</dd>
				<dt class="text-muted-foreground" title={reading.phases.wait.about}>Wait, ms</dt>
				<dd title={reading.phases.wait.about}>
					{reading.phases.wait.ms ? spread(reading.phases.wait.ms) : '–'}
				</dd>
				<dt class="text-muted-foreground" title={reading.phases.prepare.about}>Prepare, ms</dt>
				<dd title={reading.phases.prepare.about}>
					{reading.phases.prepare.ms ? spread(reading.phases.prepare.ms) : '–'}
				</dd>
				<dt class="text-muted-foreground" title={reading.phases.upload.about}>Upload, ms</dt>
				<dd title={reading.phases.upload.about}>
					{#if reading.phases.upload.ms}
						{spread(reading.phases.upload.ms)}
						<span class="text-muted-foreground"
							>{reading.phases.upload.calls?.max ?? 0} calls and {bytes(reading.phases.upload.bytes?.max ?? 0)} a frame at most; {reading.phases.upload.totalCalls.toLocaleString('en')} calls, {bytes(reading.phases.upload.totalBytes)} in all</span
						>
					{:else}
						–
					{/if}
				</dd>
				<dt class="text-muted-foreground" title={reading.phases.encode.about}>Encode, ms</dt>
				<dd title={reading.phases.encode.about}>
					{reading.phases.encode.ms ? spread(reading.phases.encode.ms) : '–'}
				</dd>
				<dt class="text-muted-foreground" title={reading.phases.gpu.about}>GPU, ms</dt>
				<dd title={reading.phases.gpu.about}>
					{#if reading.phases.gpu.ms}
						{spread(reading.phases.gpu.ms)}
						<span class="text-muted-foreground">last {reading.phases.gpu.ms.count}</span>
					{:else}
						{reading.phases.gpu.about.startsWith('not available')
							? reading.phases.gpu.about
							: 'no samples yet'}
					{/if}
				</dd>
				<dt class="text-muted-foreground" title={reading.phases.done.about}>Done, ms</dt>
				<dd title={reading.phases.done.about}>
					{reading.phases.done.ms ? spread(reading.phases.done.ms) : '–'}
					<span class="text-muted-foreground"
						>a latency bound{reading.phases.done.backlogMax === null
							? ''
							: `; ${reading.phases.done.backlogMax} in flight at most`}</span
					>
				</dd>
				<dt class="text-muted-foreground">Stalls</dt>
				<dd>
					{reading.stalls.count}
					<span class="text-muted-foreground">frames with over 16.7 ms of CPU</span>
				</dd>
				<dt class="text-muted-foreground">Drawn</dt>
				<dd>
					{#each Object.entries(reading.drawn) as [name, value] (name)}
						<span class="mr-2 inline-block">{name}: {value.toLocaleString('en')}</span>
					{:else}
						nothing yet
					{/each}
				</dd>
				<dt class="text-muted-foreground">Draw calls</dt>
				<dd>{reading.drawCalls ?? '–'}</dd>
				{#if reading.canvas}
					<dt class="text-muted-foreground">Canvas</dt>
					<dd>
						{reading.canvas.width}×{reading.canvas.height} px
						<span class="text-muted-foreground"
							>({reading.canvas.cssWidth}×{reading.canvas.cssHeight} css)</span
						>
					</dd>
				{/if}
				<dt class="text-muted-foreground">Adapter</dt>
				<dd>
					{#if reading.adapter}
						{[reading.adapter.vendor, reading.adapter.architecture, reading.adapter.description]
							.filter(Boolean)
							.join(' · ') || 'not named by the browser'}
					{:else}
						not reported by the browser
					{/if}
				</dd>
			</dl>
			{#if reading.adapter?.software}
				<p class="text-destructive" data-testid="perf-software">
					A software adapter ({reading.adapter.softwareBy}): these numbers show only that the
					readout works, and say nothing about a real GPU.
				</p>
			{/if}
		{/if}
		<Button variant="secondary" size="xs" class="self-start" onclick={copy}>Copy readings</Button>
		{#if told}
			<p role="status" class="text-muted-foreground">{told}</p>
		{/if}
		{#if byHand}
			<Textarea
				readonly
				class="h-32 font-mono text-[10px] md:text-[10px]"
				aria-label="The readings, as JSON"
				value={byHand}
			/>
		{/if}
	</Popover.Content>
</Popover.Root>
