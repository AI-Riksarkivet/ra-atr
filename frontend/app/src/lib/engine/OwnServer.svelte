<script lang="ts">
	// A server with a graphics card of the person's own. The address is enough: which kind of server it is, and which
	// models it offers, shows when it answers.
	import { Button } from '@ui-kit/core/button';
	import * as Field from '@ui-kit/core/field';
	import { Input } from '@ui-kit/core/input';
	import { Select } from '@ui-kit/core/select';
	import { Spinner } from '@ui-kit/core/spinner';
	import { StatusMark } from '@ui-kit/core/status-mark';
	import { barTo, type EndpointProblem } from '@ra-atr/reading';
	import { t } from '#lib/i18n.svelte.ts';
	import AwayNote from './AwayNote.svelte';
	import { engine } from './engine.svelte.ts';
	import type { Failure } from './failure.ts';
	import FailureNote from './FailureNote.svelte';
	import OwnWindow from './OwnWindow.svelte';
	import Prompt from './Prompt.svelte';
	import { reading } from './reading.svelte.ts';
	import { keyFor } from './remembered.ts';

	const HOW_TO_SERVE = 'https://ai-riksarkivet.github.io/ra-atr/getting-started/server/';

	let address = $state(engine.connection?.address ?? '');
	/** The key of the last server, for as long as it is that server's address. No other server is sent it. */
	const lastKey = $derived(keyFor(address, engine.connection));
	let key = $derived(lastKey);
	let connecting = $state(false);
	let problem = $state<EndpointProblem | null>(null);

	/** A server is chosen, and neither a model on this computer nor Claude. */
	const isChosen = $derived(!engine.model && engine.id !== 'claude');
	const connected = $derived(isChosen && engine.phase === 'ready');
	const isAway = $derived(isChosen && engine.phase === 'away');
	/** What is wrong with the server that was just tried, or else with the one that read until now. */
	const failure = $derived<Failure | null>(
		problem ? { trouble: problem, detail: '' } : !isChosen || isAway ? null : engine.failure,
	);
	const mayWantKey = () => ['key', 'closed', 'unreachable'].includes(failure?.trouble ?? '');
	/** Most servers want none, so it is asked for when one says so, or may want to. */
	let withKey = $state(!!engine.connection?.key || mayWantKey());

	/** The app is shown inside another page, which keeps it from the person's own servers. */
	let isShutIn = $state(false);
	void barTo('http://localhost').then((bar) => (isShutIn = bar === 'framed'));

	async function connect(e: SubmitEvent): Promise<void> {
		e.preventDefault();
		connecting = true;
		problem = null;
		problem = await engine.connect(address, key || undefined);
		withKey ||= mayWantKey();
		connecting = false;
	}
</script>

<div class="flex flex-col gap-3 rounded-lg border p-3" data-own-server>
	{#if connected && engine.connection}
		<div class="flex flex-wrap items-center justify-between gap-3" data-connected={engine.id}>
			<p class="flex min-w-0 items-start gap-2.5 text-sm">
				<StatusMark tone="success" label={t('server.connected')} class="mt-1.5" />
				<span class="min-w-0">
					<span class="block truncate">{engine.name}</span>
					<span class="text-muted-foreground block truncate font-mono text-xs"
						>{engine.connection.address}</span
					>
				</span>
			</p>
			<Button
				variant="secondary"
				size="sm"
				disabled={reading.busy}
				onclick={() => engine.select('page-reader')}>{t('server.disconnect')}</Button
			>
		</div>
		{#if engine.offered.length > 1}
			{const { address, key, model } = $derived(engine.connection)}
			<Field.Root label={t('server.model')}>
				{#snippet children({ id })}
					<Select
						{id}
						value={model}
						options={engine.offered.map(({ name, title }) => ({ value: name, label: title }))}
						disabled={reading.busy}
						onValueChange={(name) => engine.connect(address, key, name)}
					/>
				{/snippet}
			</Field.Root>
		{/if}
		{#if engine.asked}
			<p class="text-muted-foreground text-xs text-pretty">{t('server.care')}</p>
			<Prompt {...engine.asked} />
		{/if}
	{:else}
		<form class="flex flex-wrap items-end gap-2" onsubmit={connect}>
			<Field.Root label={t('server.address')} class="min-w-56 flex-1">
				{#snippet children(control)}
					<Input
						{...control}
						bind:value={address}
						placeholder="http://localhost:8000"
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
			<Button
				type="submit"
				variant="secondary"
				disabled={!address.trim() || connecting || !reading.mayChange}
			>
				{#if connecting}<Spinner size="sm" label={t('engine.connecting')} />{/if}
				{t('engine.connect')}
			</Button>
		</form>
		{#if !withKey}
			<button
				type="button"
				class="text-muted-foreground hover:text-foreground focus-visible:ring-ring self-start text-xs underline underline-offset-4 outline-none focus-visible:ring-2"
				onclick={() => (withKey = true)}>{t('server.withKey')}</button
			>
		{/if}
		{#if engine.browserAsks}
			<p class="text-sm" role="status">{t('server.browserAsks')}</p>
		{:else if failure && !connecting}
			<FailureNote title={t('engine.failed')} {failure} />
		{:else if isAway && !connecting}
			<AwayNote />
		{:else if isShutIn}
			<p class="text-muted-foreground text-xs text-pretty">{t('server.shutIn')}</p>
			<OwnWindow />
		{:else}
			<p class="text-muted-foreground text-xs">{t('server.about')}</p>
		{/if}
	{/if}
</div>
<details class="text-muted-foreground text-xs text-pretty">
	<summary
		class="hover:text-foreground focus-visible:ring-ring cursor-pointer rounded-sm outline-none focus-visible:ring-2"
		>{t('server.technical')}</summary
	>
	<p class="pt-1">
		{t('server.kinds')}
		<a
			class="hover:text-foreground focus-visible:ring-ring rounded-xs underline underline-offset-4 outline-none focus-visible:ring-2"
			href={HOW_TO_SERVE}
			target="_blank"
			rel="noreferrer">{t('server.how')}<span class="sr-only"> {t('opensNewTab')}</span></a
		>
	</p>
</details>
