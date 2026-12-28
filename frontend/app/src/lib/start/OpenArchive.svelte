<script lang="ts">
	// A volume of the National Archives', by whatever a person has of it.
	import * as Alert from '@ui-kit/core/alert';
	import { Button } from '@ui-kit/core/button';
	import { Input } from '@ui-kit/core/input';
	import { Spinner } from '@ui-kit/core/spinner';
	import { t } from '#lib/i18n.svelte.ts';
	import { openArchive, whyNotOpened } from '#lib/library/open-archive.ts';
	import { tip } from '#lib/ui/tips/index.ts';
	import { leadTo } from './open.ts';
	import { staysHere } from './still-here.ts';

	const id = $props.id();
	let reference = $state('');
	let opening = $state(false);
	let error = $state<string | null>(null);

	async function open(e: SubmitEvent): Promise<void> {
		e.preventDefault();
		opening = true;
		error = null;
		const isHere = staysHere();
		try {
			const { volume, page } = await openArchive(reference);
			await leadTo([volume], isHere(), page);
		} catch (failure) {
			error = whyNotOpened(failure);
		} finally {
			opening = false;
		}
	}
</script>

<form class="flex min-w-0 flex-col gap-2" onsubmit={open} data-open-archive>
	<div class="flex flex-wrap items-center gap-2">
		<label class="text-muted-foreground text-sm max-sm:basis-full" for="{id}-reference"
			>{t('archive.title')}</label
		>
		<Input
			id="{id}-reference"
			bind:value={reference}
			placeholder={t('archive.short')}
			{...tip(t('archive.how'))}
			autocomplete="off"
			spellcheck={false}
			class="w-64 min-w-0 flex-1"
		/>
		<Button type="submit" variant="secondary" disabled={!reference.trim() || opening}>
			{#if opening}<Spinner size="sm" label={t('volume.opening')} />{/if}
			{t('archive.open')}
		</Button>
	</div>
	{#if error}
		<Alert.Root variant="destructive" size="sm" live="polite" class="max-w-xl">
			<Alert.Description class="break-words">{error}</Alert.Description>
		</Alert.Root>
	{/if}
</form>
