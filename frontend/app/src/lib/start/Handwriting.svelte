<script lang="ts">
	// Old paper, and on it two pages of old writing, faint, that drift by behind the question that the start page begins with.
	// The same paper lies over it behind the question and what stands under it, and the page itself below, where it ends.
	// That place is counted from the top: the field below grows when pages are chosen in it.
	import DriftingInk from '#lib/shell/DriftingInk.svelte';
</script>

<div aria-hidden="true" class="absolute inset-0 bg-(image:--paper)"></div>
<DriftingInk class="text-ink/75" />
<div
	aria-hidden="true"
	class="absolute inset-0 bg-(image:--paper) mask-[radial-gradient(ellipse_42rem_20rem_at_50%_14rem,black_38%,rgb(0_0_0/0.7)_64%,transparent)]"
></div>
<div
	aria-hidden="true"
	class="from-background absolute inset-x-0 bottom-0 h-2/5 bg-linear-to-t to-transparent"
></div>
