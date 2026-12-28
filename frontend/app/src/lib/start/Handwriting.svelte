<script lang="ts">
	// Two lines of the letter that comes with the app, large and faint, behind the question that the start page begins
	// with. They are outlines, so that they are sharp at any size, and fade towards the middle, where something is written
	// over them, and towards their end below.
	import ink from './handwriting.svg';
</script>

<div
	aria-hidden="true"
	class="bg-foreground/14 absolute inset-0 [mask-composite:intersect] [mask-position:46%_50%,center,center] [mask-size:cover,auto,auto] [mask-repeat:no-repeat]"
	style:mask-image="url({ink}), radial-gradient(ellipse 42rem 20rem, transparent 38%, rgb(0 0 0 /
	0.3) 64%, black), linear-gradient(black 78%, transparent)"
></div>
