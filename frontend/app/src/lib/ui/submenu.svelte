<script lang="ts">
	// A menu that opens beside an entry of another one. The design system's menu (`@ui-kit/core/dropdown-menu`) has no part
	// for it yet: these are the library's own that it is made of, in its look.
	import type { Snippet } from 'svelte';
	import { ChevronRight } from '@lucide/svelte';
	import { DropdownMenu } from 'bits-ui';

	let { label, children }: { label: string; children: Snippet } = $props();
</script>

<DropdownMenu.Sub>
	<DropdownMenu.SubTrigger
		class="data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground data-[state=open]:bg-accent data-[state=open]:text-accent-foreground flex cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-none select-none"
		>{label}<ChevronRight class="text-muted-foreground ml-auto size-4" /></DropdownMenu.SubTrigger
	>
	<DropdownMenu.Portal>
		<DropdownMenu.SubContent
			collisionPadding={8}
			class="bg-popover text-popover-foreground data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 shadow-float z-50 max-h-(--bits-menu-content-available-height) min-w-32 overflow-x-hidden overflow-y-auto rounded-lg p-1 outline-none"
		>
			{@render children()}
		</DropdownMenu.SubContent>
	</DropdownMenu.Portal>
</DropdownMenu.Sub>
