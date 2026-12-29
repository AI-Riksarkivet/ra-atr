<script lang="ts">
	// Where a volume is from: an archive or a library, or one picture or several of the person's own.
	import { FileImage, Images, Landmark, type LucideProps } from '@lucide/svelte';
	import type { Volume } from '#lib/library/library.svelte.ts';

	let { volume, ...rest }: LucideProps & { volume: Volume } = $props();
	const Icon = $derived(
		volume.kind === 'archive' || volume.kind === 'library'
			? Landmark
			: volume.pages.length === 1
				? FileImage
				: Images,
	);
</script>

<Icon aria-hidden="true" {...rest} />
