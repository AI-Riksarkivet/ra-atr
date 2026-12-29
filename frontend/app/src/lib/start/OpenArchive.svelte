<script lang="ts">
	// A volume of the National Archives' or of another library's, by whatever a person has of it. It takes the place where files are dropped.
	import * as Alert from '@ui-kit/core/alert';
	import { Button } from '@ui-kit/core/button';
	import { Input } from '@ui-kit/core/input';
	import { Spinner } from '@ui-kit/core/spinner';
	import { t } from '#lib/i18n.svelte.ts';
	import { openArchive, whyNotOpened } from '#lib/library/open-archive.ts';
	import { leadTo } from './open.ts';
	import { staysHere } from './still-here.ts';

	let {
		reference = $bindable(),
		onleave,
	}: {
		reference: string;
		/** The person has nothing of the archive's after all. */
		onleave: () => void;
	} = $props();

	const id = $props.id();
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

<form class="flex flex-col gap-2" onsubmit={open} data-open-archive>
	<div class="flex items-center gap-2">
		<label class="sr-only" for="{id}-reference">{t('archive.title')}</label>
		<Input
			id="{id}-reference"
			bind:value={reference}
			placeholder={t('archive.such')}
			aria-describedby="{id}-how"
			autocomplete="off"
			spellcheck={false}
			class="min-w-0 flex-1"
			onkeydown={(e: KeyboardEvent) => e.key === 'Escape' && onleave()}
			{@attach (field: HTMLElement) => field.focus()}
		/>
		<Button type="submit" disabled={!reference.trim() || opening}>
			{#if opening}<Spinner size="sm" label={t('volume.opening')} />{/if}
			{t('archive.open')}
		</Button>
	</div>
	<p id="{id}-how" class="text-muted-foreground text-xs">{t('archive.how')}</p>
	{#if error}
		<Alert.Root variant="destructive" size="sm" live="polite">
			<Alert.Description class="break-words">{error}</Alert.Description>
		</Alert.Root>
	{/if}
</form>
