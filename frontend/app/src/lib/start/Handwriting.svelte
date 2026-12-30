<script lang="ts">
	// Old paper, and on it two lines of the letter that comes with the app, large and faint, behind the question that the
	// start page begins with. They are outlines, so that they are sharp at any size, and fade towards the middle, where
	// something is written over them, and towards their end below, where the paper ends too.
	import ink from './handwriting.svg';

	let { isNew }: { /** It is written, and not there already. */ isNew: boolean } = $props();
</script>

<div
	aria-hidden="true"
	class="absolute inset-0 bg-(image:--paper) mask-[linear-gradient(black_60%,transparent)]"
></div>
<div
	aria-hidden="true"
	class={[
		'bg-ink absolute inset-0 [mask-composite:intersect] [mask-position:46%_50%,center,center] [mask-size:cover,auto,auto] [mask-repeat:no-repeat]',
		isNew && 'motion-safe:animate-written',
	]}
	style:mask-image="url({ink}), radial-gradient(ellipse 42rem 20rem, transparent 38%, rgb(0 0 0 /
	0.3) 64%, black), linear-gradient(black 78%, transparent)"
></div>
