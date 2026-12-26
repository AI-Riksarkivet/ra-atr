<script lang="ts">
	// In the place of a small picture that could not be fetched. The browser's own sign for that looks like a fault.
	import { ImageOff } from '@lucide/svelte';
</script>

<ImageOff
	class="text-muted-foreground absolute inset-0 m-auto size-6"
	strokeWidth={1.25}
	aria-hidden="true"
	data-no-picture
/>
