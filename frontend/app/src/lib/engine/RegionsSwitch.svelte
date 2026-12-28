<script lang="ts">
	// Whether a model that the app does not know is to say where on the page its text stands. That takes longer, and small
	// models guess the places, so it is asked for only where a person wants it.
	import { Switch } from '@ui-kit/core/switch';
	import { t } from '#lib/i18n.svelte.ts';
	import { engine } from './engine.svelte.ts';
	import { reading } from './reading.svelte.ts';

	let { isOn }: { isOn: boolean } = $props();
	const id = $props.id();
</script>

<div class="flex flex-col gap-1 text-sm" data-ask-regions>
	<label class="flex items-center justify-between gap-3">
		{t('regions')}
		<Switch
			bind:checked={() => isOn, (isWanted) => engine.askForRegions(isWanted)}
			disabled={reading.busy}
			aria-describedby={id}
		/>
	</label>
	<p {id} class="text-muted-foreground text-xs text-pretty">{t('regions.about')}</p>
</div>
