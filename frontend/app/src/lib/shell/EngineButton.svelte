<script lang="ts">
	// What reads, on every page: where it runs, its name, and how far it is with what it does; and the choice of another
	// behind it. Joined to it is the way to stop a reading, which goes on whatever page is open.
	import { Button } from '@ui-kit/core/button';
	import { Dialog } from '@ui-kit/core/dialog';
	import { Spinner } from '@ui-kit/core/spinner';
	import { StatusMark, type StatusMarkTone } from '@ui-kit/core/status-mark';
	import { ChevronDown, Monitor, Server, Square } from '@lucide/svelte';
	import AwayNote from '#lib/engine/AwayNote.svelte';
	import EngineChoice from '#lib/engine/EngineChoice.svelte';
	import { engine, type EnginePhase } from '#lib/engine/engine.svelte.ts';
	import { phaseInWords } from '#lib/engine/phase-in-words.ts';
	import { reading } from '#lib/engine/reading.svelte.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import { JOINED } from '#lib/ui/joined.ts';
	import { tip } from '#lib/ui/tips/index.ts';
	import { awake } from './awake.svelte.ts';
	import { engineDialog } from './engine-dialog.svelte.ts';
	import KeepAwake from './KeepAwake.svelte';

	const TONES: Readonly<Record<EnginePhase, StatusMarkTone>> = {
		off: 'neutral',
		asking: 'warning',
		loading: 'accent',
		away: 'warning',
		ready: 'success',
		failed: 'destructive',
	};

	const isReading = $derived(reading.pages.length > 0 && engine.phase !== 'away');
	const tone = $derived(reading.picturesAway ? 'warning' : TONES[engine.phase]);
	const percent = $derived(engine.phase === 'loading' ? engine.progress.percent : null);
	const phase = $derived(phaseInWords());
	/** What it does now, where that is to be seen: how far a start or a reading is, or what it waits for. */
	const beside = $derived.by((): string => {
		if (percent !== null) return `${Math.floor(percent)} %`;
		return ['failed', 'asking', 'away'].includes(engine.phase) ? phase : reading.howFar;
	});
	/** All of it in words, with what is seen on the button in one piece. */
	const said = $derived(
		[t(engine.model ? 'engine.button.here' : 'engine.button.server'), engine.name, beside]
			.filter(Boolean)
			.join(' ') + (beside && percent === null ? '' : `: ${phase}`),
	);
	const Where = $derived(engine.model ? Monitor : Server);

	/** The way to stop has the keyboard: it stays until that is elsewhere. */
	let holds = $state(false);
</script>

<div class={JOINED}>
	<Button
		variant="secondary"
		onclick={() => (engineDialog.open = true)}
		aria-label={said}
		aria-haspopup="dialog"
		{...tip(awake.isOn ? t('awake.now') : '')}
		data-engine={engine.id}
		data-engine-phase={engine.phase}
		data-engine-reads={reading.pages[0]?.id}
	>
		<span class="relative flex size-4 items-center justify-center">
			{#if isReading}<Spinner size="sm" label="" aria-hidden="true" />
			{:else}
				<Where />
				<StatusMark
					{tone}
					class="ring-sidebar bg-sidebar absolute -right-1 -bottom-0.5 rounded-full ring-2"
				/>
			{/if}
		</span>
		<!-- Where there is no room for both, how far it is matters more than its name. -->
		<span class={['max-w-48 truncate leading-normal max-sm:hidden', isReading && 'max-xl:hidden']}
			>{engine.name}</span
		>
		{#if beside}<span
				class="text-muted-foreground text-xs whitespace-nowrap tabular-nums max-sm:hidden">{beside}</span
			>{/if}
		<ChevronDown data-icon="inline-end" class="text-muted-foreground -mx-0.5" />
	</Button>
	{#if reading.busy || holds}
		<Button
			variant="secondary"
			size="icon"
			class="border-l-border border-l!"
			aria-label={t('read.stop.what')}
			aria-disabled={!reading.busy}
			onclick={() => reading.stop()}
			onfocus={({ currentTarget }: FocusEvent) =>
				(holds = (currentTarget as Element).matches(':focus-visible'))}
			onblur={() => (holds = false)}
			data-action="stop-reading"><Square fill="currentColor" /></Button
		>
	{/if}
</div>

<Dialog.Root bind:open={engineDialog.open}>
	<Dialog.Content class="flex max-h-[90svh] max-w-xl flex-col gap-0 overflow-hidden p-0">
		<div class="flex min-h-0 flex-col gap-5 overflow-y-auto p-7">
			<div class="flex flex-col gap-1.5">
				<Dialog.Title>{t('engine.title')}</Dialog.Title>
				<Dialog.Description>{t('engine.about')}</Dialog.Description>
			</div>
			{#if reading.picturesAway}<AwayNote pictures />{/if}
			<EngineChoice />
			<KeepAwake />
		</div>
		<div class="border-border flex justify-end border-t px-7 py-4">
			<Button variant="secondary" onclick={() => (engineDialog.open = false)}>{t('done')}</Button>
		</div>
	</Dialog.Content>
</Dialog.Root>
