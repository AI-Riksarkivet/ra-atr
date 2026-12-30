<script lang="ts">
	// The pages of an open volume that are not open yet, asked for where it is from as the dialog around this opens. Whoever
	// adds some stays where they are.
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import * as Alert from '@ui-kit/core/alert';
	import { Button } from '@ui-kit/core/button';
	import { Spinner } from '@ui-kit/core/spinner';
	import { toast } from '@ui-kit/core/toast';
	import { volumePath } from '#lib/addresses.ts';
	import { amountOf } from '#lib/amounts.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import { titleOf, type Volume } from '#lib/library/library.svelte.ts';
	import { findMore, whyNotOpened, type FoundVolume } from '#lib/library/open-archive.ts';
	import { opened } from '#lib/opened.ts';
	import ChoosePages from '#lib/start/ChoosePages.svelte';

	let { volume, onclose }: { volume: Volume; onclose: () => void } = $props();

	let found = $state.raw<FoundVolume | null>(null);
	/** Why it could not be had. */
	let failed = $state<string | null>(null);

	async function look(): Promise<void> {
		failed = null;
		try {
			found = await findMore(volume);
		} catch (why) {
			failed = whyNotOpened(why);
		}
	}
	void look();

	function add(found: FoundVolume, numbers?: ReadonlySet<number>): void {
		const { id } = volume;
		found.open(numbers);
		onclose();
		const n = numbers?.size ?? found.pages.length - found.here.size;
		const isInView = opened.volumeId === id && opened.pageName === null;
		toast(amountOf('choose.added', n, { name: titleOf(volume) }), {
			action: isInView
				? undefined
				: { label: t('show'), onClick: () => void goto(resolve(volumePath(id))) },
		});
	}
</script>

{#if found && found.here.size < found.pages.length}
	<ChoosePages
		{found}
		isAdding
		onopen={(numbers) => found && add(found, numbers)}
		oncancel={onclose}
	/>
{:else if found}
	<p class="text-sm">{t('choose.whole')}</p>
	<Button class="justify-self-end" onclick={onclose}>{t('close')}</Button>
{:else if failed}
	<Alert.Root variant="destructive" size="sm" live="polite">
		<Alert.Description class="break-words">{failed}</Alert.Description>
	</Alert.Root>
	<div class="flex justify-end gap-2">
		<Button variant="secondary" onclick={onclose}>{t('cancel')}</Button>
		<Button onclick={look}>{t('tryAgain')}</Button>
	</div>
{:else}
	<div class="flex min-h-40 items-center justify-center">
		<Spinner label={t('choose.looking')} showLabel />
	</div>
{/if}
