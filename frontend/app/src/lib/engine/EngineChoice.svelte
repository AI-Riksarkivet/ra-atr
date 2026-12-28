<script lang="ts">
	// The choice of what reads: a model that runs in this browser, by how well it goes with this computer, each with what it
	// gives and what it costs; or a server with a graphics card of the person's own.
	import { StatusMark, type StatusMarkTone } from '@ui-kit/core/status-mark';
	import * as ToggleGroup from '@ui-kit/core/toggle-group';
	import { cn } from '@ui-kit/core/utils';
	import { Check } from '@lucide/svelte';
	import { getLocale, t } from '#lib/i18n.svelte.ts';
	import { megabytes } from '#lib/amounts.ts';
	import { bringIntoView } from '#lib/ui/into-view.ts';
	import { engine } from './engine.svelte.ts';
	import { BROWSER_ENGINES, type BrowserEngine } from './engines.ts';
	import EngineState from './EngineState.svelte';
	import { adviceOn, memoryInWords, paceInWords, verdictInWords } from './fit-in-words.ts';
	import { byFit, fitOf, type Computer, type Verdict } from './fit.ts';
	import OwnServer from './OwnServer.svelte';
	import { reading } from './reading.svelte.ts';

	let {
		manages = true,
	}: {
		/** What is chosen can be started and removed here. False: what the person does next starts it. */
		manages?: boolean;
	} = $props();

	const TONES: Readonly<Record<Verdict, StatusMarkTone>> = {
		card: 'success',
		builtIn: 'warning',
		processor: 'warning',
		memory: 'warning',
		phone: 'warning',
		insecure: 'neutral',
		noWebGpu: 'neutral',
		noCard: 'neutral',
	};

	const name = $props.id();
	const locale = $derived(getLocale());
	const { computer } = $derived(engine);

	/** Which half is on show: the one that reads, until the person looks at the other. */
	let where = $derived(engine.model ? 'here' : 'server');

	/** Pages that wait for a server which is away do not wait for it any longer. */
	function choose({ id }: BrowserEngine): void {
		if (reading.busy) reading.stop();
		engine.select(id);
	}
</script>

<div class="flex min-w-0 flex-col gap-4">
	<div class="flex flex-col gap-2">
		<ToggleGroup.Root bind:value={where} label={t('engine.where')}>
			<ToggleGroup.Item value="here">{t('engine.where.here')}</ToggleGroup.Item>
			<ToggleGroup.Item value="server">{t('engine.where.server')}</ToggleGroup.Item>
		</ToggleGroup.Root>
		<p class="text-muted-foreground text-sm">
			{t(where === 'here' ? 'engine.where.here.about' : 'engine.where.server.about')}
		</p>
	</div>

	{#if where === 'server'}
		<OwnServer />
	{:else}
		<fieldset class="flex min-w-0 flex-col gap-4">
			<legend class="sr-only">{t('engine.title')}</legend>
			{#if computer}
				{#each byFit(BROWSER_ENGINES, computer) as { verdict, models } (verdict)}
					{const heading = $derived(`${name}-${verdict}`)}
					{const advice = $derived(adviceOn(verdict))}
					<div
						class="flex flex-col gap-2"
						role="group"
						aria-labelledby={heading}
						data-fit={verdict}
					>
						<div class="flex items-start gap-2 text-sm">
							<StatusMark tone={TONES[verdict]} class="mt-1.5" />
							<div class="flex min-w-0 flex-col gap-0.5 text-pretty">
								<p id={heading}>{verdictInWords(verdict, computer)}</p>
								{#if advice}<p class="text-muted-foreground text-xs">{advice}</p>{/if}
							</div>
						</div>
						{@render choices(models, computer)}
					</div>
				{/each}
			{:else}
				{@render choices(BROWSER_ENGINES)}
			{/if}
		</fieldset>
	{/if}
</div>

{#snippet choices(models: readonly BrowserEngine[], computer?: Computer)}
	<div class="divide-border flex flex-col divide-y overflow-hidden rounded-lg border">
		{#each models as model (model.id)}
			{const isChosen = $derived(model.id === engine.id)}
			{const on = $derived(computer && fitOf(model, computer).on)}
			<!-- What there is to do about the chosen one stands in its place, and not in its label. -->
			<div
				class={cn(
					'relative flex min-w-0 scroll-my-3 flex-col transition-[background-color,box-shadow] duration-(--duration-fast)',
					'has-checked:bg-secondary/70 has-checked:shadow-[inset_2px_0_0_0_var(--primary)]',
					'has-[input:focus-visible]:ring-ring has-[input:focus-visible]:z-10 has-[input:focus-visible]:ring-2',
				)}
				{@attach isChosen && bringIntoView}
			>
				<label
					class={cn(
						'not-has-checked:hover:bg-accent/70 flex cursor-pointer flex-col gap-0.5 px-3 py-2.5',
						'has-disabled:text-muted-foreground has-disabled:cursor-default has-disabled:hover:bg-transparent',
					)}
				>
					<input
						type="radio"
						class="sr-only"
						{name}
						value={model.id}
						disabled={on === null || !reading.mayChange}
						checked={isChosen}
						onchange={() => choose(model)}
						data-engine-choice={model.id}
					/>
					<span class="flex items-baseline justify-between gap-3">
						<span class="min-w-0 text-sm"
							>{model.name[locale]}
							<span class="text-muted-foreground">{model.reads[locale]}</span></span
						>
						<span
							class="text-muted-foreground flex shrink-0 items-center gap-1 text-xs tabular-nums"
						>
							{#if engine.kept.has(model.id)}
								<Check class="size-3.5" />{t('engine.kept')}
							{:else}
								{const size = $derived(megabytes(model.megabytes, locale))}
								{engine.former.has(model.id) ? t('engine.former', { size }) : size}
							{/if}
						</span>
					</span>
					<span class="text-muted-foreground text-xs text-pretty"
						>{model.about[locale]} {computer && on && paceInWords(model, computer)}</span
					>
					{#if isChosen && on}
						<span class="text-muted-foreground flex flex-wrap gap-x-3 pt-1 text-xs">
							<span>{t(`engine.gives.${model.gives}`)}</span>
							<span>{memoryInWords(model, on)}</span>
						</span>
					{/if}
				</label>
				{#if isChosen && on !== null}
					<div class="px-3 pb-3"><EngineState {manages} /></div>
				{/if}
			</div>
		{/each}
	</div>
{/snippet}
