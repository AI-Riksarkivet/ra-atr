/** How pages are shown and what a drag does on them: the same from page to page. */
import type { MarkLook, PageTarget, StageWording, Tool } from '@ra-atr/page-viewer';
import {
	AS_DESIGNED,
	AS_IT_IS,
	AT_FIRST,
	blockColour,
	perfEnabled,
	showPerf,
	turned,
	type Adjust,
	type Marks,
} from '@ra-atr/page-viewer/light';
import { t } from '#lib/i18n.svelte.ts';
import { keptLook, type KeptLook } from './kept-look.ts';
import { ALL_TEXT, type TextFilter } from './text-filter.ts';

class Look {
	tool = $state<Tool>('hand');
	/** A magnifying glass goes with the pointer over the page. */
	lens = $state(false);
	/** What becomes of a frame that is drawn on the page: a model reads it, or the person writes in it. */
	frame = $state<'read' | 'write'>('read');
	adjust = $state<Adjust>({ ...AS_IT_IS });
	#kept = $state.raw<KeptLook>(keptLook.read());
	#measured = $state(perfEnabled());
	/** The marks are hidden for a while. */
	#bare = $state(false);
	/** The text as blocks with their lines, or as running text. */
	textAs = $state<'lines' | 'text'>('lines');
	/** What of the text is shown. */
	only = $state.raw<TextFilter>(ALL_TEXT);
	/** What was searched for where a page was opened from: the page goes on with it. */
	sought = $state.raw<{ page: string; words: string } | null>(null);

	/** What of a page the person is led to from elsewhere: it is chosen once that page is open. */
	led = $state.raw<{ page: string; target: PageTarget } | null>(null);

	/**
	 * What is drawn over the page, where the page has it (`shownOn`). Where that is nothing, only what is pointed at, chosen
	 * or searched for is drawn.
	 */
	get marks(): readonly Marks[] {
		return this.#bare ? [] : this.#kept.marks;
	}

	/** Draw this kind of marks too, or no longer. */
	turn(one: Marks): void {
		this.#keep({ marks: turned(this.marks, one) });
		this.#bare = false;
	}

	/** Hide all marks for a while, or bring them back. */
	hide(): void {
		if (this.#kept.marks.length > 0) this.#bare = !this.#bare;
		else this.#keep({ marks: AT_FIRST });
	}

	/** The colours of the marks, and how opaque they are. */
	get markLook(): MarkLook {
		return this.#kept.look;
	}
	set markLook(look: MarkLook) {
		this.#keep({ look });
	}

	/** What a search has found is marked in this colour from now on. */
	paintFound(colour: string): void {
		this.markLook = { ...this.markLook, found: { ...this.markLook.found, colour } };
	}

	/** The colours that the person keeps among the swatches. */
	get ownColours(): string[] {
		return this.#kept.own;
	}
	set ownColours(own: string[]) {
		this.#keep({ own });
	}

	/** The text's filter stands open. It and the tags have one place: opening either closes the other. */
	get filterOpen(): boolean {
		return this.#kept.filter;
	}
	set filterOpen(filter: boolean) {
		this.#keep({ filter, tags: this.tagsOpen && !filter });
	}

	/** The kinds of tag stand open over the text. */
	get tagsOpen(): boolean {
		return this.#kept.tags && !this.#kept.filter;
	}
	set tagsOpen(tags: boolean) {
		this.#keep({ tags, filter: this.filterOpen && !tags });
	}

	/** The gallery's filter stands open beside it. */
	get galleryFilter(): boolean {
		return this.#kept.galleryFilter;
	}
	set galleryFilter(galleryFilter: boolean) {
		this.#keep({ galleryFilter });
	}

	/** How many scans stand side by side in the gallery; null: the app chooses. */
	get columns(): number | null {
		return this.#kept.columns;
	}
	set columns(columns: number | null) {
		this.#keep({ columns });
	}

	/** The same for the pictures that are cut out of the pages. */
	get pictureColumns(): number | null {
		return this.#kept.pictureColumns;
	}
	set pictureColumns(pictureColumns: number | null) {
		this.#keep({ pictureColumns });
	}

	/** The gallery's pictures have the regions on them that were found. */
	get sketch(): boolean {
		return this.#kept.sketch;
	}
	set sketch(sketch: boolean) {
		this.#keep({ sketch });
	}

	/** The page view says how fast it draws. */
	get measured(): boolean {
		return this.#measured;
	}
	set measured(on: boolean) {
		showPerf(on);
		this.#measured = on;
	}

	/** `#rrggbb` that a kind of block (`classKey`) is drawn in. */
	colourOf(kind: string): string {
		return blockColour(kind, this.markLook.areas);
	}

	constructor() {
		this.#paint();
	}

	/** The texts mark what is found in the colour that it has on the page (`app.css`). */
	#paint(): void {
		const { colour } = this.markLook.found;
		if (typeof document === 'undefined') return;
		const { style } = document.documentElement;
		// As designed it is brighter in the dark.
		if (colour === AS_DESIGNED.found.colour) style.removeProperty('--found');
		else style.setProperty('--found', colour);
	}

	#keep(changed: Partial<KeptLook>): void {
		this.#kept = { ...this.#kept, ...changed };
		keptLook.write(this.#kept);
		this.#paint();
	}
}

export const look = new Look();

/** What the page stage says, in the person's language. */
export const stageWording = (): StageWording => ({
	viewer: t('stage.viewer'),
	failed: t('stage.failed'),
	fetching: t('stage.fetching'),
	opening: t('stage.opening'),
	tryAgain: t('tryAgain'),
	drawnWithGpu: t('stage.drawnWithGpu'),
	shownSmaller: (drawn, full) => t('stage.shownSmaller', { drawn, full }),
	zoom: {
		controls: t('zoom.controls'),
		level: t('zoom.level'),
		out: t('zoom.out'),
		in: t('zoom.in'),
		fit: t('zoom.fit'),
		fitAbout: t('zoom.fit.about'),
		actual: t('zoom.actual'),
	},
});
