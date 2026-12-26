<script lang="ts">
	// Under the header, where the app is open in windows of different versions: which of them has what is kept on this
	// computer, and how this one gets it back.
	import * as Alert from '@ui-kit/core/alert';
	import { Button } from '@ui-kit/core/button';
	import { t } from '#lib/i18n.svelte.ts';
	import { library } from '#lib/library/library.svelte.ts';
</script>

{#if library.waits || library.outdated}
	<Alert.Root
		variant="warning"
		size="sm"
		class="shrink-0 rounded-none border-x-0 border-t-0"
		data-print="hide"
		data-other-windows
	>
		<Alert.Description class="flex flex-wrap items-center gap-x-4 gap-y-2">
			{t(library.outdated ? 'windows.outdated' : 'windows.waits')}
			{#if library.outdated}
				<Button
					variant="secondary"
					size="sm"
					data-action="load-new"
					onclick={() => location.reload()}>{t('windows.load')}</Button
				>
			{/if}
		</Alert.Description>
	</Alert.Root>
{/if}
