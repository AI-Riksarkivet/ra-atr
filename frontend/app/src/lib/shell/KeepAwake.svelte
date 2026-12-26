<script lang="ts">
	// Whether the computer may fall asleep while the app works, which it does not do by itself then.
	import { Switch } from '@ui-kit/core/switch';
	import OwnWindow from '#lib/engine/OwnWindow.svelte';
	import { t } from '#lib/i18n.svelte.ts';
	import { awake } from './awake.svelte.ts';

	const id = $props.id();
</script>

<div class="border-border flex flex-col gap-2 border-t pt-4 text-sm" data-keep-awake>
	<label class="flex items-center justify-between gap-3">
		{t('awake')}
		<Switch
			bind:checked={() => awake.wanted && !awake.bar, (on) => (awake.wanted = on)}
			disabled={awake.bar !== null}
			aria-describedby={id}
		/>
	</label>
	<p {id} class="text-muted-foreground text-xs text-pretty">
		{t(awake.bar ? `awake.${awake.bar}` : 'awake.about')}
	</p>
	{#if awake.bar === 'framed'}<OwnWindow />{/if}
</div>
