<script lang="ts">
	// A server of the person's own for similar pictures. It is another program than the one that reads, with an address of
	// its own.
	import { Button } from '@ui-kit/core/button';
	import * as Field from '@ui-kit/core/field';
	import { Input } from '@ui-kit/core/input';
	import { StatusMark } from '@ui-kit/core/status-mark';
	import type { EndpointProblem } from '@ra-atr/reading';
	import { t } from '#lib/i18n.svelte.ts';
	import WaitButton from '#lib/ui/WaitButton.svelte';
	import FailureNote from './FailureNote.svelte';
	import { pictureServer } from './picture-server.svelte.ts';

	const HOW_TO_SERVE =
		'https://ai-riksarkivet.github.io/ra-atr/getting-started/server/#similar-pictures';

	const id = $props.id();
	const { server } = $derived(pictureServer);
	let address = $state('');
	let key = $state('');
	let withKey = $state(false);
	let isConnecting = $state(false);
	let problem = $state<EndpointProblem | null>(null);

	async function connect(e: SubmitEvent): Promise<void> {
		e.preventDefault();
		isConnecting = true;
		problem = null;
		problem = await pictureServer.connect(address, key || undefined);
		withKey ||= ['key', 'closed', 'unreachable'].includes(problem ?? '');
		isConnecting = false;
	}

	function disconnect(): void {
		address = server?.address ?? '';
		pictureServer.disconnect();
	}
</script>

<section class="flex flex-col gap-1.5" aria-labelledby={id} data-picture-server>
	<h3 {id} class="text-sm font-medium">{t('small.likeness')}</h3>
	<p class="text-muted-foreground text-xs text-pretty">
		{t('pictureServer.about')}
		<a
			class="hover:text-foreground focus-visible:ring-ring rounded-xs underline underline-offset-4 outline-none focus-visible:ring-2"
			href={HOW_TO_SERVE}
			target="_blank"
			rel="noreferrer">{t('server.how')}<span class="sr-only"> {t('opensNewTab')}</span></a
		>
	</p>
	<div class="flex flex-col gap-3 rounded-lg border p-3">
		{#if server}
			<div class="flex flex-wrap items-center justify-between gap-3">
				<p class="flex min-w-0 items-start gap-2.5 text-sm">
					<StatusMark tone="success" label={t('server.connected')} class="mt-1.5" />
					<span class="min-w-0">
						<span class="block truncate">EmbeddingGemma 2</span>
						<span class="text-muted-foreground block truncate font-mono text-xs"
							>{server.address}</span
						>
					</span>
				</p>
				<Button variant="secondary" size="sm" onclick={disconnect}>{t('server.disconnect')}</Button>
			</div>
		{:else}
			<form class="flex flex-wrap items-end gap-2" onsubmit={connect}>
				<Field.Root label={t('server.address')} class="min-w-56 flex-1">
					{#snippet children(control)}
						<Input
							{...control}
							bind:value={address}
							placeholder="http://localhost:8001"
							autocomplete="off"
							spellcheck={false}
							class="font-mono"
						/>
					{/snippet}
				</Field.Root>
				{#if withKey}
					<Field.Root label={t('server.key')} class="min-w-40 flex-1">
						{#snippet children(control)}
							<Input {...control} bind:value={key} type="password" autocomplete="off" />
						{/snippet}
					</Field.Root>
				{/if}
				<WaitButton
					type="submit"
					variant="secondary"
					disabled={!isConnecting && !address.trim()}
					isWaiting={isConnecting}
					waits={t('engine.connecting.short')}>{t('engine.connect')}</WaitButton
				>
			</form>
			{#if !withKey}
				<button
					type="button"
					class="text-muted-foreground hover:text-foreground focus-visible:ring-ring self-start text-xs underline underline-offset-4 outline-none focus-visible:ring-2"
					onclick={() => (withKey = true)}>{t('server.withKey')}</button
				>
			{/if}
			{#if problem === 'answer'}
				<p class="text-destructive-ink text-sm" role="alert">{t('pictureServer.other')}</p>
			{:else if problem}
				<FailureNote title={t('engine.failed')} failure={{ trouble: problem, detail: '' }} />
			{/if}
		{/if}
	</div>
</section>
