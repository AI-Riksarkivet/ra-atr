<script lang="ts">
	// Whether whoever runs the app is told how it does.
	import { Switch } from '@ui-kit/core/switch';
	import { t } from '#lib/i18n.svelte.ts';
	import { telemetry } from './telemetry.svelte.ts';

	let { to }: { to: string } = $props();
	const id = $props.id();
</script>

<div class="flex flex-col gap-1 text-sm" data-sharing>
	<label class="flex items-start justify-between gap-3">
		<span class="wrap-anywhere">{t('sharing', { to })}</span>
		<Switch bind:checked={telemetry.isOn} aria-describedby={id} />
	</label>
	<p {id} class="text-muted-foreground text-xs text-pretty">{t('sharing.about')}</p>
</div>
