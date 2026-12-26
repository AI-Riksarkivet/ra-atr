<script lang="ts">
	// What is done with every scan without asking, with a switch for each.
	import { Switch } from '@ui-kit/core/switch';
	import { t } from '#lib/i18n.svelte.ts';
	import { scans } from '#lib/scans/scans.svelte.ts';

	const STEPS = ['cut', 'turn', 'skip'] as const;
	const id = $props.id();
</script>

<div class="flex flex-col gap-2.5 text-sm" role="group" aria-labelledby={id}>
	<p {id} class="text-muted-foreground text-xs font-medium">{t('scan.itself')}</p>
	{#each STEPS as step (step)}
		<label class="flex items-center justify-between gap-3" data-automatic={step}>
			{t(`scan.itself.${step}`)}
			<Switch
				bind:checked={
					() => scans.automatic[step],
					(on) => (scans.automatic = { ...scans.automatic, [step]: on })
				}
			/>
		</label>
	{/each}
	<p class="text-muted-foreground text-xs text-pretty">{t('scan.itself.about')}</p>
</div>
