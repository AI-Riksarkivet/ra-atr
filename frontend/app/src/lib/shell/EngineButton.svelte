<script lang="ts">
	// What reads, on every page: its name, what it runs on, and how far it is with what it does. It opens the choice of
	// another. Joined to it are the way to stop a reading, which goes on whatever page is open, and for a longer one the
	// wish to be told when it is done.
	import { Button } from '@ui-kit/core/button';
	import { Spinner } from '@ui-kit/core/spinner';
	import { StatusMark, type StatusMarkTone } from '@ui-kit/core/status-mark';
	import { toast } from '@ui-kit/core/toast';
	import { Bell, BellRing, ChevronDown, Monitor, Server } from '@lucide/svelte';
	import { engine, type EnginePhase } from '#lib/engine/engine.svelte.ts';
	import { phaseInWords } from '#lib/engine/phase-in-words.ts';
	import { reading } from '#lib/engine/reading.svelte.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import { JOINED } from '#lib/ui/joined.ts';
	import { tip } from '#lib/ui/tips/index.ts';
	import { awake } from './awake.svelte.ts';
	import { bell } from './bell.svelte.ts';
	import { engineDialog } from './engine-dialog.svelte.ts';
	import StopIcon from '#lib/ui/StopIcon.svelte';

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
	/** What it runs on, once that is known. */
	const on = $derived.by((): string => {
		if (engine.model) return engine.fit?.on ? t(`engine.on.${engine.fit.on}`) : '';
		if (engine.id === 'claude') return t('engine.on.claude');
		// A server without a name of its own is called that already.
		const server = t('engine.server');
		return engine.name === server ? '' : server;
	});
	/** All of it in words, with what is seen on the button in one piece. */
	const said = $derived(
		[t(engine.model ? 'engine.button.here' : 'engine.button.server'), engine.name, beside || on]
			.filter(Boolean)
			.join(' ') + (beside && percent === null ? '' : `: ${phase}`),
	);
	const Where = $derived(engine.model ? Monitor : Server);

	/** One of those that come with a reading has the keyboard: they stay until that is elsewhere. */
	let holds = $state(false);

	/** Where the browser was told no before, it does not ask again. */
	async function turnBell(): Promise<void> {
		await bell.turn(!bell.isOn);
		if (bell.mute === 'denied')
			toast.warning(t('bell.denied'), { id: 'bell', description: t('bell.denied.do') });
	}
</script>

<div
	class={JOINED}
	onfocusin={({ target }) =>
		(holds = (target as Element).matches(':focus-visible:not([data-engine])'))}
	onfocusout={({ currentTarget, relatedTarget }) =>
		(holds &&= currentTarget.contains(relatedTarget as Node | null))}
>
	<Button
		variant="secondary"
		onclick={() => engineDialog.show()}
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
					class="ring-card bg-card absolute -right-1 -bottom-0.5 rounded-full ring-2"
				/>
			{/if}
		</span>
		<!-- Where there is no room for both, how far it is matters more than its name. -->
		<span class={['max-w-60 truncate leading-normal max-sm:hidden', isReading && 'max-xl:hidden']}
			><span class="text-muted-foreground mr-1 font-normal max-lg:hidden"
				>{t('engine.model')}:
			</span>{engine.name}</span
		>
		<!-- Where it runs gives way to what it does. -->
		{#if beside || on}<span
				class={[
					'text-muted-foreground text-xs whitespace-nowrap tabular-nums',
					beside ? 'max-sm:hidden' : 'max-md:hidden',
				]}
				data-engine-on={on}>{beside || on}</span
			>{/if}
		<ChevronDown data-icon="inline-end" class="text-muted-foreground -mx-0.5" />
	</Button>
	{#if reading.busy || holds}
		<!-- One page is soon read. Where no bell can ring there is none; the dialog says why. -->
		{#if reading.progress.of > 1 && (!bell.mute || bell.mute === 'denied')}
			<Button
				variant="secondary"
				size="icon"
				class="border-l-border border-l!"
				aria-label={t('bell')}
				aria-pressed={bell.isOn}
				onclick={turnBell}
				data-action="bell"
			>
				{#if bell.isOn}<BellRing />{:else}<Bell />{/if}
			</Button>
		{/if}
		<!-- For whoever is elsewhere meanwhile: where the page has a button that stops the reading, that one is enough. -->
		<Button
			variant="secondary"
			size="icon"
			class="border-l-border border-l! in-[:has([data-action=stop])]:hidden"
			aria-label={t('read.stop.what')}
			aria-disabled={!reading.busy}
			onclick={() => reading.stop()}
			data-action="stop-reading"><StopIcon /></Button
		>
	{/if}
</div>
