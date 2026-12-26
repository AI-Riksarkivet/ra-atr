<script lang="ts">
	// What the browser's tab is called: where the person is, and before that how far it is with what they wait for, for
	// whoever looks at another tab meanwhile.
	import { engine } from '#lib/engine/engine.svelte.ts';
	import { phaseInWords } from '#lib/engine/phase-in-words.ts';
	import { reading } from '#lib/engine/reading.svelte.ts';
	import { t } from '#lib/i18n.svelte.ts';

	let { of = [] }: { /** From the page to the volume. */ of?: readonly (string | undefined)[] } =
		$props();

	const howFar = $derived.by((): string => {
		if (engine.phase === 'loading') {
			const { percent } = engine.progress;
			return percent === null ? phaseInWords() : `${Math.floor(percent)} %`;
		}
		if (engine.phase === 'away') return phaseInWords();
		if (reading.pages.length === 0) return reading.howFar;
		const { at, of } = reading.progress;
		return of > 1 ? `${at}/${of}` : t('page.status.reading');
	});
</script>

<svelte:head>
	<title>{[howFar, ...of, t('app.title')].filter(Boolean).join(' · ')}</title>
</svelte:head>
