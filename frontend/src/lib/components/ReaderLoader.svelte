<script lang="ts">
	import { onMount } from 'svelte';
	import { appState } from '$lib/stores/app-state.svelte';
	import { Button } from '$lib/components/ui/button';
	import { READER_TOTAL_SIZE } from '$lib/reader-config';
	import { t } from '$lib/i18n.svelte';

	interface Props {
		onBack: () => void;
	}
	let { onBack }: Props = $props();

	const reader = appState.reader;
	let ws = $derived(reader.client.state);
	/** The visitor has read the CPU warning and goes on. */
	let acceptedCpu = $state(false);

	onMount(async () => {
		if (reader.ready || reader.loading) return;
		// With a graphics card the load starts at once; without one the visitor is told the cost first.
		if ((await reader.probe()) === 'gpu') void reader.load();
	});

	function continueOnCpu() {
		acceptedCpu = true;
		void reader.load();
	}

	const mb = (bytes: number) => Math.round(bytes / 1e6).toLocaleString();
	let percent = $derived(
		ws.bytes && ws.bytes.total > 0
			? Math.min(100, Math.round((ws.bytes.done / ws.bytes.total) * 100))
			: (ws.progress ?? 0),
	);
	let stepLabel = $derived(
		ws.phase === 'loading' && ws.step ? t(`reader.step.${ws.step}`) : t('reader.starting'),
	);
	let askCpu = $derived(
		reader.support === 'cpu' && !acceptedCpu && !reader.loading && !reader.ready,
	);
</script>

<div class="mx-auto w-full max-w-md space-y-5">
	<div class="space-y-3 text-center">
		<h1
			class="text-3xl font-bold tracking-tight bg-gradient-to-r from-foreground to-foreground/60 bg-clip-text text-transparent"
		>
			{t('app.title')}
		</h1>
		<p class="text-sm text-muted-foreground leading-relaxed max-w-sm mx-auto">
			{t('reader.desc')}. {t('reader.private')}
		</p>
	</div>

	{#if askCpu}
		<div class="rounded-xl border border-border/50 bg-card/50 backdrop-blur-sm p-5 space-y-3">
			<h3 class="text-sm font-semibold">{t('reader.cpu.title')}</h3>
			<p class="text-xs text-muted-foreground leading-relaxed">{t('reader.cpu.body')}</p>
			<div class="flex gap-2">
				<Button size="sm" onclick={continueOnCpu}>{t('reader.cpu.continue')}</Button>
				<Button variant="outline" size="sm" onclick={onBack}>{t('reader.back')}</Button>
			</div>
		</div>
	{:else if reader.loadError}
		<div class="rounded-xl border border-destructive/30 bg-destructive/5 p-4 space-y-2">
			<p class="text-sm font-medium text-destructive">{t('reader.failed')}</p>
			<p class="text-xs text-muted-foreground break-words">{reader.loadError}</p>
			<div class="flex gap-2">
				<Button variant="outline" size="sm" onclick={() => void reader.load()}
					>{t('models.retry')}</Button
				>
				<Button variant="outline" size="sm" onclick={onBack}>{t('reader.back')}</Button>
			</div>
		</div>
	{:else}
		<div
			class="relative rounded-xl bg-card/50 backdrop-blur-sm p-5 space-y-4 {reader.ready
				? 'border border-border/50'
				: 'border-glow'}"
			data-reader-load={reader.ready ? 'ready' : (ws.step ?? 'starting')}
		>
			<div class="flex items-center justify-between">
				<h3 class="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
					{reader.ready ? t('reader.ready') : stepLabel}
				</h3>
				<span class="text-xs text-muted-foreground/60 font-mono">{READER_TOTAL_SIZE}</span>
			</div>
			{#if !reader.ready}
				<div class="h-1.5 rounded-full bg-muted overflow-hidden">
					<div
						class="h-full rounded-full bg-primary transition-all duration-500 progress-shimmer"
						style="width: {ws.step === 'download' ? percent : 100}%"
						class:animate-pulse={ws.step !== 'download'}
					></div>
				</div>
				<p class="text-[0.7rem] text-muted-foreground font-mono min-h-4">
					{#if ws.step === 'download' && ws.bytes}
						{mb(ws.bytes.done)} MB {t('reader.of')}
						{mb(ws.bytes.total)} MB{ws.bytes.fromDisk ? ` (${t('reader.fromDisk')})` : ''}
					{:else if ws.detail}
						{ws.detail}
					{/if}
				</p>
			{/if}
		</div>
		<p class="text-center text-[0.65rem] text-muted-foreground/50">{t('models.cached')}</p>
	{/if}
</div>
