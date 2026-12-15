<script lang="ts">
	import { goto } from '$app/navigation';
	import { appState } from '$lib/stores/app-state.svelte';
	import AppHeader from '$lib/components/layout/app-header.svelte';
	import ModelManager from '$lib/components/ModelManager.svelte';
	import ModePicker from '$lib/components/ModePicker.svelte';
	import ReaderLoader from '$lib/components/ReaderLoader.svelte';
	import { gpuServerUrl } from '$lib/gpu-client';
	import {
		setSelectedModelId,
		MODEL_PROFILES,
		PAGE_READER_ID,
		type ModelProfileId,
	} from '$lib/model-config';
	import { READER_TOTAL_SIZE } from '$lib/reader-config';
	import { t, locale } from '$lib/i18n.svelte';
	import { hasWebGpu } from '$lib/webgpu';

	let mode = $state<'model' | 'pick' | 'wasm' | 'reader'>('model');
	/** null until the browser has answered. */
	let webGpu = $state<boolean | null>(null);
	$effect(() => {
		hasWebGpu().then((has) => (webGpu = has));
	});
	function handleModelSelected(id: ModelProfileId) {
		setSelectedModelId(id);
		mode = 'pick';
	}

	// The page reader has no GPU-server mode: it loads at once.
	function handleReaderSelected() {
		setSelectedModelId(PAGE_READER_ID);
		mode = 'reader';
	}

	// Redirect to viewer once models are ready (WASM loaded, or the page reader)
	$effect(() => {
		if (appState.htr.modelsReady || appState.reader.ready) goto('/viewer');
	});

	function handleChooseGpu() {
		goto('/viewer');
	}

	function handleChooseWasm() {
		gpuServerUrl.set('');
		mode = 'wasm';
		appState.htr.loadModels();
	}
</script>

<AppHeader />

<div class="relative flex flex-1 items-center justify-center overflow-hidden">
	<video
		class="absolute inset-0 w-full h-full object-cover opacity-15 pointer-events-none"
		src="/flying-papers.mp4"
		loop
		muted
		autoplay
		playsinline
	></video>
	<div class="relative w-full max-w-2xl px-8">
		{#if mode === 'model'}
			<div class="space-y-3 text-center mb-6">
				<h1
					class="text-3xl font-bold tracking-tight bg-gradient-to-r from-foreground to-foreground/60 bg-clip-text text-transparent"
				>
					{t('app.title')}
				</h1>
				<p class="text-sm text-muted-foreground">{t('model.choose')}</p>
			</div>
			<div class="flex flex-col gap-3 w-full max-w-md mx-auto">
				{#each Object.values(MODEL_PROFILES) as profile (profile.id)}
					{@const unavailable = profile.reader === 'minicpm' && webGpu === false}
					<button
						class="rounded-xl border border-border/50 bg-card/50 backdrop-blur-sm p-5 text-left hover:border-primary/50 transition-colors disabled:opacity-50 disabled:hover:border-border/50 disabled:cursor-not-allowed"
						disabled={unavailable}
						onclick={() => handleModelSelected(profile.id)}
					>
						<h3 class="text-sm font-semibold">{profile.name[locale()]}</h3>
						<p class="text-xs text-muted-foreground mt-1">{profile.description[locale()]}</p>
						{#if unavailable}
							<p class="text-xs text-amber-600 dark:text-amber-400 mt-1" data-needs-webgpu>
								{t('model.needsWebGpu')}
							</p>
						{/if}
						<p class="text-[0.65rem] text-muted-foreground/60 font-mono mt-2">
							{profile.totalSize}
						</p>
					</button>
				{/each}
				<button
					class="rounded-xl border border-border/50 bg-card/50 backdrop-blur-sm p-5 text-left hover:border-primary/50 transition-colors"
					onclick={handleReaderSelected}
				>
					<div class="flex items-center justify-between gap-2">
						<h3 class="text-sm font-semibold">{t('reader.name')}</h3>
						<span
							class="rounded-full border border-border px-2 py-0.5 text-[0.6rem] font-medium text-muted-foreground"
							>WebGPU</span
						>
					</div>
					<p class="text-xs text-muted-foreground mt-1">{t('reader.desc')}</p>
					<p class="text-[0.65rem] text-muted-foreground/60 font-mono mt-2">
						{READER_TOTAL_SIZE}
					</p>
				</button>
			</div>
		{:else if mode === 'reader'}
			<ReaderLoader onBack={() => (mode = 'model')} />
		{:else if mode === 'pick'}
			<ModePicker onChooseGpu={handleChooseGpu} onChooseWasm={handleChooseWasm} />
		{:else}
			<ModelManager
				modelProgress={appState.htr.modelProgress}
				onLoadModels={() => appState.htr.loadModels()}
				modelsReady={appState.htr.modelsReady}
				autoLoading={appState.htr.stage === 'loading_models'}
				error={appState.htr.error}
				onDismissError={() => (appState.htr.error = null)}
			/>
		{/if}
	</div>
</div>
