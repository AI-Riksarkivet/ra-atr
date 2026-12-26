/** What a person has chosen to see of how the readings of a volume compare: it is there still when they come back. */
import type { Source } from './texts.ts';

export class Choice {
	/** What the readings are measured against; null: what is most likely to be right. */
	against = $state<Source | null>(null);
	/** That a line stands in another place counts as well. */
	isOrdered = $state(false);
	/** What the pages are sorted by: a reading, or their numbers; null: the first reading. */
	by = $state<Source | 'page' | null>(null);
	/** From the most wrong to the least, or from the last page to the first. */
	isDown = $state(true);
	/** How far down the pages they were, in pixels. */
	at = 0;

	sort(by: Source | 'page', sortedBy: Source | 'page'): void {
		this.isDown = by === sortedBy ? !this.isDown : by !== 'page';
		this.by = by;
	}
}
