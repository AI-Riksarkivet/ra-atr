<script lang="ts">
	// Where what was read is kept: in this browser, and on the app's server for the archive's volumes where it has one.
	import { Button } from '@ui-kit/core/button';
	import { StatusMark, type StatusMarkTone } from '@ui-kit/core/status-mark';
	import { amountOf } from '#lib/amounts.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import { library, type Volume } from '#lib/library/library.svelte.ts';
	import { serverCopy } from '#lib/library/server-copy.svelte.ts';
	import { tip } from '#lib/ui/tips/index.ts';
	import { tellLost } from './lost-files.ts';

	let { volume }: { volume: Volume } = $props();

	interface State {
		tone: StatusMarkTone;
		words: string;
		why?: string;
		/** Says more of it, with what can be done. */
		onpress?: () => void;
	}

	const state = $derived.by((): State => {
		if (!library.keeps) {
			const why = t(library.outdated ? 'windows.outdated' : 'kept.nowhere.why');
			return { tone: 'warning', words: t('kept.nowhere'), why };
		}
		if (library.isCopying) return { tone: 'accent', words: t('kept.saving') };
		const lost = library.lostOf(volume).length + library.missingOf(volume).length;
		if (lost > 0) {
			const words = amountOf('kept.without', lost);
			return { tone: 'warning', words, onpress: () => tellLost(volume) };
		}
		if (!serverCopy.on || volume.kind !== 'archive') {
			const why = library.mayBeCleared ? t('kept.here.why') : undefined;
			return { tone: 'success', words: t('kept.here'), why };
		}
		if (serverCopy.error)
			return { tone: 'destructive', words: t('kept.notThere'), why: serverCopy.error };
		if (serverCopy.saving) return { tone: 'accent', words: t('kept.saving') };
		// The server's format has no place for the page reader's blocks (server-copy.svelte.ts).
		if (volume.pages.some((page) => page.groups.some(({ reader }) => reader)))
			return { tone: 'success', words: t('kept.hereOnly'), why: t('kept.hereOnly.why') };
		return { tone: 'success', words: t('kept.there') };
	});
</script>

<span
	class="text-muted-foreground hidden items-center gap-1.5 px-2 text-xs whitespace-nowrap lg:flex"
	role="status"
	{...tip(state.why)}
>
	{#if state.onpress}
		<Button variant="outline" size="xs" onclick={state.onpress} data-action="lost-files">
			<StatusMark tone={state.tone} size="sm" />{state.words}
		</Button>
	{:else}
		<StatusMark tone={state.tone} size="sm" />{state.words}
	{/if}
</span>
