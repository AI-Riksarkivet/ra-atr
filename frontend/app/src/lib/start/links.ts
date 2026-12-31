import { toast } from '@ui-kit/core/toast';
import { amountOf } from '#lib/amounts.ts';

/** Links are not followed (`Dropped`): whoever has chosen a folder is told of those in it. */
export function tellOfLinks(links: readonly string[] = []): void {
	if (links.length > 0) toast.warning(amountOf('add.links', links.length, { name: links[0] }));
}
