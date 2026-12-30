<script lang="ts">
	// The kinds of name that the model is to look for, each to be ticked.
	import { Checkbox } from '@ui-kit/core/checkbox';
	import { t } from '#lib/i18n.svelte.ts';
	import { lookedFor, tagName } from './tags.svelte.ts';

	let { disabled = false, onturn }: { disabled?: boolean; onturn?: () => void } = $props();
</script>

<fieldset class="flex flex-wrap items-center gap-x-3 gap-y-1.5" {disabled}>
	<legend class="text-muted-foreground float-left mr-1">{t('tags.suggest.for')}</legend>
	{#each lookedFor.choices as kind (kind)}
		<label class="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap">
			<Checkbox
				checked={lookedFor.has(kind)}
				{disabled}
				onCheckedChange={(on) => {
					lookedFor.turn(kind, on);
					onturn?.();
				}}
				data-look-for={kind}
			/>{tagName(kind)}
		</label>
	{/each}
</fieldset>
