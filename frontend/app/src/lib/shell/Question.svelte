<script lang="ts">
	// Asks back before something is lost (`ask`, in question.svelte.ts).
	import * as Alert from '@ui-kit/core/alert';
	import { AlertDialog } from '@ui-kit/core/alert-dialog';
	import { buttonVariants } from '@ui-kit/core/button';
	import { t } from '#lib/i18n.svelte.ts';
	import { asked } from './question.svelte.ts';

	const question = $derived(asked.question);
</script>

<AlertDialog.Root bind:open={() => asked.open, (open) => !open && asked.answer(false)}>
	<AlertDialog.Portal>
		<AlertDialog.Overlay />
		<AlertDialog.Content>
			<AlertDialog.Title>{question?.title}</AlertDialog.Title>
			<AlertDialog.Description class="flex flex-col gap-3 whitespace-pre-line">
				{question?.body}
				{#if question?.warning}
					<Alert.Root variant="warning" size="sm">
						<Alert.Description>{question.warning}</Alert.Description>
					</Alert.Root>
				{/if}
			</AlertDialog.Description>
			<div class="flex justify-end gap-2">
				<AlertDialog.Cancel>{t('cancel')}</AlertDialog.Cancel>
				<AlertDialog.Action
					onclick={() => asked.answer(true)}
					class={question?.destructive ? buttonVariants({ variant: 'destructive' }) : ''}
					>{question?.yes}</AlertDialog.Action
				>
			</div>
		</AlertDialog.Content>
	</AlertDialog.Portal>
</AlertDialog.Root>
