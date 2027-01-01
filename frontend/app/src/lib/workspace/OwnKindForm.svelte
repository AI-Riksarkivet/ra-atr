<script lang="ts">
	// A kind of tag that the person makes themselves.
	import type { Attachment } from 'svelte/attachments';
	import { Button } from '@ui-kit/core/button';
	import { Input } from '@ui-kit/core/input';
	import { t } from '#lib/i18n.svelte.ts';
	import { kindCalled, ownKinds } from './tags.svelte.ts';

	let {
		onadd,
		oncancel,
		field,
		class: className,
	}: {
		onadd: (kind: string) => void;
		oncancel?: () => void;
		/** What is done with the field once it is there. */
		field?: Attachment<HTMLInputElement>;
		class?: string;
	} = $props();

	let name = $state('');

	function onsubmit(e: SubmitEvent): void {
		e.preventDefault();
		const kind = ownKinds.add(name);
		if (!kind) return;
		name = '';
		onadd(kind);
	}
</script>

<form class={['flex items-center gap-1', className]} {onsubmit}>
	<Input
		bind:value={name}
		maxlength={40}
		class="h-7 w-32 flex-1 px-2 text-xs"
		aria-label={t('tags.kind.name')}
		placeholder={t('tags.kind.like')}
		onkeydown={(e: KeyboardEvent) => {
			if (e.key !== 'Escape' || !oncancel) return;
			e.preventDefault();
			e.stopPropagation();
			oncancel();
		}}
		{@attach field}
	/>
	<Button type="submit" size="xs" disabled={kindCalled(name) === null}>{t('tags.kind.add')}</Button>
	{#if oncancel}<Button size="xs" variant="secondary" onclick={oncancel}>{t('cancel')}</Button>{/if}
</form>
