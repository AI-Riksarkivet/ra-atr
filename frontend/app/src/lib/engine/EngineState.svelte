<script lang="ts">
	// Where the chosen engine stands, and the one thing to do about it: start it, answer its question, wait for it, or
	// try again.
	import * as Alert from '@ui-kit/core/alert';
	import { Button } from '@ui-kit/core/button';
	import { Progress } from '@ui-kit/core/progress';
	import { Spinner } from '@ui-kit/core/spinner';
	import { Download, Play } from '@lucide/svelte';
	import { getLocale, t } from '#lib/i18n.svelte.ts';
	import { megabytes } from '#lib/amounts.ts';
	import { StepTrack } from '#lib/ui/step-track/index.ts';
	import { tip } from '#lib/ui/tips/index.ts';
	import AwayNote from './AwayNote.svelte';
	import { engine } from './engine.svelte.ts';
	import { keptOf } from './engines.ts';
	import FailureNote from './FailureNote.svelte';
	import { memoryInWords, paceInWords } from './fit-in-words.ts';
	import { reading } from './reading.svelte.ts';
	import RemoveModel from './RemoveModel.svelte';

	let {
		apart = false,
		manages = true,
		stops = true,
		onretry = () => void engine.ready(),
	}: {
		/** It stands apart from the choice of what reads, and offers that where this one cannot be started. */
		apart?: boolean;
		/** It can be started and removed here. False: what the person does next starts it. */
		manages?: boolean;
		/** It can be told to give up a start. False: the way to stop is beside it. */
		stops?: boolean;
		/** What to do where it is tried again and has nothing to go on with. */
		onretry?: () => void;
	} = $props();

	const kept = $derived(engine.model !== null && engine.kept.has(engine.model.id));
	const takes = $derived(
		engine.model && engine.fit?.on ? memoryInWords(engine.model, engine.fit.on) : '',
	);
	const progress = $derived(engine.progress);

	/** The choice that this stands under has told how slow it is. */
	function start(): void {
		engine.answer(true);
		void engine.ready();
	}
</script>

<div class="flex flex-col gap-2" data-engine-state={engine.phase}>
	{#if engine.phase === 'asking' && engine.model && engine.computer}
		{const pace = paceInWords(engine.model, engine.computer) ?? ''}
		<Alert.Root variant="warning" size="sm">
			<Alert.Title>{t('trouble.graphics')}</Alert.Title>
			<Alert.Description>{t('reader.cpu.body', { name: engine.name, pace })}</Alert.Description>
		</Alert.Root>
		<div class="flex flex-wrap gap-2">
			<Button size="sm" onclick={() => engine.answer(true)}>{t('reader.cpu.continue')}</Button>
			<Button size="sm" variant="secondary" onclick={() => engine.answer(false)}
				>{t('cancel')}</Button
			>
		</div>
	{:else if engine.phase === 'loading'}
		{#if progress.steps.length > 0}
			<StepTrack steps={progress.steps} current={progress.at} label={t('engine.steps')} />
		{/if}
		<div class="flex items-center justify-between gap-3 text-sm">
			<span class="flex min-w-0 items-center gap-2" aria-live="polite">
				{#if progress.percent === null}<Spinner size="sm" label="" aria-hidden="true" />{/if}
				<span class="truncate">{progress.step}</span>
			</span>
			{#if progress.done !== undefined && progress.total !== undefined}
				<span class="text-muted-foreground shrink-0 text-xs tabular-nums"
					>{t('n.of', {
						n: megabytes(progress.done, getLocale()),
						total: megabytes(progress.total, getLocale()),
					})}</span
				>
			{/if}
		</div>
		{#if progress.percent !== null}
			<Progress value={progress.percent} segments={40} aria-label={progress.step} />
		{/if}
		{#if stops}
			<Button size="sm" variant="secondary" class="self-end" onclick={() => engine.unload()}
				>{t('cancel')}</Button
			>
		{/if}
	{:else if engine.phase === 'away'}
		<AwayNote {apart} />
	{:else if engine.failure}
		<FailureNote
			title={t('engine.failed')}
			failure={engine.failure}
			lead={engine.failure.detail.endsWith(': 401') ? t('engine.needsToken') : undefined}
			onretry={() => {
				if (!reading.goOn()) onretry();
			}}
			elsewhere={apart}
		/>
	{:else if engine.phase === 'ready'}
		<div class="flex flex-wrap items-center justify-between gap-2">
			<p class="text-muted-foreground text-sm">
				{engine.model ? t('engine.readyHere') : t('engine.readyThere', { name: engine.name })}
			</p>
			{#if engine.model && kept && manages}
				<div class="flex flex-wrap items-center gap-1">
					<Button
						variant="secondary"
						size="sm"
						onclick={() => engine.unload()}
						data-action="free-memory"
						{...tip(t('rest.now.about'))}>{t('rest.now')}</Button
					>
					<RemoveModel model={engine.model} />
				</div>
			{/if}
		</div>
		{#if engine.model && !kept}
			<svelte:boundary>
				{#if (await keptOf(engine.model.id)) !== 'all'}
					<p class="text-muted-foreground text-xs text-pretty">{t('engine.notKept')}</p>
				{/if}
				{#snippet pending()}{/snippet}
			</svelte:boundary>
		{/if}
	{:else if engine.model}
		{const begun = $derived(engine.begun.has(engine.model.id))}
		{const former = $derived(engine.former.has(engine.model.id))}
		<!-- The choice of what reads says itself what is kept here and what is downloaded. -->
		{const about = $derived(
			begun
				? 'engine.isBegun'
				: former
					? 'engine.isFormer'
					: apart && (kept ? 'engine.isKept' : 'engine.willKeep'),
		)}
		<div class="flex flex-wrap items-center gap-x-3 gap-y-2">
			{#if manages}
				<Button size="sm" onclick={start}>
					{#if kept}
						<Play data-icon="inline-start" />{t('engine.start')}
					{:else}
						{const size = $derived(megabytes(engine.model.megabytes, getLocale()))}
						<Download data-icon="inline-start" />{t('engine.download', { size })}
					{/if}
				</Button>
			{/if}
			<p class="text-muted-foreground min-w-48 flex-1 text-xs text-pretty">
				{about ? t(about) : ''}
				{takes}
			</p>
			{#if manages && (kept || begun || former)}
				<div class="ml-auto"><RemoveModel model={engine.model} /></div>
			{/if}
		</div>
	{:else}
		<Button class="self-start" onclick={() => engine.ready()}>{t('engine.connect')}</Button>
	{/if}
</div>
