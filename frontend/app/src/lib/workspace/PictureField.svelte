<script lang="ts">
	// A search field for pictures: what is looked for is written in it, or is a picture of one's own, chosen at its end.
	import { Button } from '@ui-kit/core/button';
	import { SearchInput } from '@ui-kit/core/search-input';
	import { toast } from '@ui-kit/core/toast';
	import { ImageUp } from '@lucide/svelte';
	import { t } from '#lib/i18n.svelte.ts';
	import { tip } from '#lib/ui/tips/index.ts';
	import { toLookFor } from './own-picture.ts';

	let {
		ref = $bindable(null),
		value = $bindable(),
		label,
		placeholder,
		about,
		class: className,
		onpicture,
		...rest
	}: {
		ref?: HTMLElement | null;
		value: string;
		label: string;
		placeholder?: string;
		/** What happens with a picture of one's own. */
		about: string;
		class?: string;
		onpicture: (picture: File) => void;
		'data-search-all'?: boolean;
	} = $props();

	let input = $state<HTMLInputElement>();
	async function bring(): Promise<void> {
		const file = input?.files?.[0];
		if (!input || !file) return;
		// The same one can be chosen again.
		input.value = '';
		const picture = await toLookFor(file);
		if (picture) onpicture(picture);
		else toast.error(t('pictures.own.none'));
	}
</script>

<div class={['relative', className]}>
	<!-- The button that clears the field stands before this one. -->
	<SearchInput
		{...rest}
		bind:ref
		bind:value
		{label}
		{placeholder}
		clearLabel={t('search.clear')}
		class="w-full [&_button]:right-8 [&_input]:pr-15"
	/>
	<input
		bind:this={input}
		type="file"
		accept="image/*"
		class="hidden"
		onchange={bring}
		data-own-picture
	/>
	<Button
		variant="ghost"
		size="icon-xs"
		class="absolute top-1/2 right-1 -translate-y-1/2 [&_svg]:size-4"
		aria-label={t('pictures.own')}
		{...tip(`${t('pictures.own')}. ${about}`)}
		onclick={() => input?.click()}><ImageUp /></Button
	>
</div>
