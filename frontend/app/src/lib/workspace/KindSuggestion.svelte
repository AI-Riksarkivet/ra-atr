<script lang="ts">
	// What a model takes a picture for, and a person's yes or no: the same on its card and in the text of its page.
	import { Button } from '@ui-kit/core/button';
	import { classKey } from '@ra-atr/document';
	import { kindName } from '#lib/block-names.ts';
	import { t } from '#lib/i18n.svelte.ts';

	let {
		kind,
		tabindex,
		class: className,
		onanswer,
	}: {
		/** The kind of block that is suggested. */
		kind: string;
		tabindex?: number;
		class?: string;
		onanswer: (isRight: boolean) => void;
	} = $props();
</script>

<!-- Dashed, for nobody has said so yet. -->
<div
	class={[
		'border-primary/60 flex min-w-0 items-center gap-1 rounded-md border border-dashed py-0.5 pr-0.5 pl-2 text-xs',
		className,
	]}
	data-suggested={classKey(kind)}
>
	<span class="min-w-0 flex-1 truncate"
		>{t('pictures.suggested', { kind: kindName(classKey(kind)) })}</span
	>
	<Button variant="secondary" size="xs" {tabindex} onclick={() => onanswer(true)}
		>{t('pictures.yes')}</Button
	>
	<Button variant="secondary" size="xs" {tabindex} onclick={() => onanswer(false)}
		>{t('pictures.no')}</Button
	>
</div>
