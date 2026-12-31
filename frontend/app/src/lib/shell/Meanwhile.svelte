<script lang="ts">
	// What the app does by itself for a person who has something read: it does not let the computer fall asleep, tells
	// them when it is done, reads a page again that was not read in full, and gives the memory back that the model took. The page that it is shown in may let it do
	// neither of the first two.
	import { Switch } from '@ui-kit/core/switch';
	import { engine } from '#lib/engine/engine.svelte.ts';
	import OwnWindow from '#lib/engine/OwnWindow.svelte';
	import { t } from '#lib/i18n.svelte.ts';
	import { twice } from '#lib/reader/twice.svelte.ts';
	import { awake, type Bar } from './awake.svelte.ts';
	import { bell, type Mute } from './bell.svelte.ts';
	import { MINUTES, rest } from './rest.svelte.ts';

	const id = $props.id();
	const isFramed = $derived(awake.bar === 'framed' || bell.mute === 'framed');

	const about = (what: 'awake' | 'bell' | 'rest' | 'twice', bar: Bar | Mute | null): string => {
		if (bar === 'barred') return t('meanwhile.barred');
		if (bar === 'denied') return `${t('bell.denied')}. ${t('bell.denied.do')}`;
		return what === 'rest' ? t('rest.about', { n: MINUTES }) : t(`${what}.about`);
	};
</script>

{#snippet choice(
	what: 'awake' | 'bell' | 'rest' | 'twice',
	bar: Bar | Mute | null,
	isOn: boolean,
	turn: (on: boolean) => void,
)}
	<div class="flex flex-col gap-2" data-meanwhile={what}>
		<label class="flex items-center justify-between gap-3">
			{t(what)}
			<Switch
				bind:checked={() => isOn && !bar, turn}
				disabled={bar !== null}
				aria-describedby="{id}-{what} {id}-framed"
			/>
		</label>
		<p id="{id}-{what}" class="text-muted-foreground text-xs text-pretty">{about(what, bar)}</p>
	</div>
{/snippet}

<div class="border-border flex flex-col gap-4 border-t pt-4 text-sm">
	{@render choice('awake', awake.bar, awake.wanted, (on) => (awake.wanted = on))}
	{@render choice('bell', bell.mute, bell.isOn, (on) => void bell.turn(on))}
	{#if engine.model?.id === 'page-reader'}
		{@render choice('twice', null, twice.wanted, (on) => (twice.wanted = on))}
	{/if}
	{#if engine.model}
		{@render choice('rest', null, rest.wanted, (on) => (rest.wanted = on))}
	{/if}
	{#if isFramed}
		<p id="{id}-framed" class="text-muted-foreground text-xs text-pretty">
			{t('meanwhile.framed')}
		</p>
		<OwnWindow />
	{/if}
</div>
