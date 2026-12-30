<script lang="ts">
	// Claude reads with an API key of the person's own. What leaves the computer and what it costs stands above the key,
	// so that nobody sends a page without having been told.
	import { Button } from '@ui-kit/core/button';
	import * as Field from '@ui-kit/core/field';
	import { Input } from '@ui-kit/core/input';
	import { StatusMark } from '@ui-kit/core/status-mark';
	import { CLAUDE, type EndpointProblem } from '@ra-atr/reading';
	import { getLocale, t } from '#lib/i18n.svelte.ts';
	import AwayNote from './AwayNote.svelte';
	import { engine } from './engine.svelte.ts';
	import type { Failure } from './failure.ts';
	import FailureNote from './FailureNote.svelte';
	import { reading } from './reading.svelte.ts';
	import WaitButton from '#lib/ui/WaitButton.svelte';

	const KEYS = 'https://platform.claude.com/settings/keys';

	let key = $state('');
	let connecting = $state(false);
	let problem = $state<EndpointProblem | null>(null);

	const isChosen = $derived(engine.id === 'claude');
	const isAway = $derived(isChosen && engine.phase === 'away');
	const failure = $derived<Failure | null>(
		problem ? { trouble: problem, detail: '' } : isChosen && !isAway ? engine.failure : null,
	);
	const spent = $derived.by(() => {
		const { pages, dollars } = engine.spent;
		if (pages === 0) return t('claude.spent.none');
		const cost = dollars.toLocaleString(getLocale(), { style: 'currency', currency: 'USD' });
		return t(pages === 1 ? 'claude.spent.one' : 'claude.spent.many', { n: pages, cost });
	});

	async function connect(e: SubmitEvent): Promise<void> {
		e.preventDefault();
		connecting = true;
		problem = null;
		problem = await engine.connectClaude(key.trim());
		connecting = false;
		if (!problem) key = '';
	}
</script>

<div class="flex flex-col gap-3 rounded-lg border p-3 text-sm" data-claude>
	{#if isChosen && engine.phase === 'ready'}
		<div class="flex flex-wrap items-center justify-between gap-3" data-connected="claude">
			<p class="flex min-w-0 items-start gap-2.5">
				<StatusMark tone="success" label={t('server.connected')} class="mt-1.5" />
				<span class="min-w-0">
					<span class="block">{CLAUDE.name}</span>
					<span class="text-muted-foreground block text-xs" data-spent>{spent}</span>
				</span>
			</p>
			<Button
				variant="secondary"
				size="sm"
				disabled={reading.busy}
				onclick={() => engine.leaveClaude()}>{t('server.disconnect')}</Button
			>
		</div>
		<p class="text-muted-foreground text-xs text-pretty">
			{t('claude.spent.about')}
			{t('server.care')}
		</p>
	{:else}
		<ul class="flex list-disc flex-col gap-1.5 pl-4 text-pretty">
			<li>{t('claude.leaves')}</li>
			<li>{t('claude.keeps')}</li>
			<li>{t('claude.costs')}</li>
		</ul>
		<form class="flex flex-wrap items-end gap-2" onsubmit={connect}>
			<Field.Root label={t('server.key')} class="min-w-56 flex-1">
				{#snippet children(control)}
					<Input
						{...control}
						bind:value={key}
						type="password"
						placeholder="sk-ant-…"
						autocomplete="off"
						class="font-mono"
					/>
				{/snippet}
			</Field.Root>
			<WaitButton
				type="submit"
				disabled={!connecting && (!key.trim() || !reading.mayChange)}
				isWaiting={connecting}
				waits={t('engine.connecting.short')}>{t('claude.connect')}</WaitButton
			>
		</form>
		{#if failure && !connecting}
			<FailureNote title={t('engine.failed')} {failure} />
		{:else if isAway && !connecting}
			<AwayNote />
		{/if}
		<p class="text-muted-foreground text-xs text-pretty">
			{t('claude.key.about')}
			<a
				class="hover:text-foreground focus-visible:ring-ring rounded-xs underline underline-offset-4 outline-none focus-visible:ring-2"
				href={KEYS}
				target="_blank"
				rel="noreferrer">{t('claude.key.get')}<span class="sr-only"> {t('opensNewTab')}</span></a
			>
		</p>
	{/if}
</div>
