/** The regions of a page while a person puts them in order, by pressing them as they are to be read. */
import { readingOrder } from '@ra-atr/document';
import { edits } from '#lib/library/edits.svelte.ts';
import type { ImageDocument } from '#lib/types.ts';

/** What it needs of the text's view. */
interface OrderedView {
	readonly page: ImageDocument;
	readonly canArrange: boolean;
	clear(): void;
}

export class RegionOrder {
	readonly #view: OrderedView;
	/** Those that were pressed by now, one after the other. Null: the regions are not put in order. */
	#pressed = $state.raw<readonly string[] | null>(null);
	/** How they stood before, and the order of those that are not pressed yet. */
	#before: readonly string[] = [];
	#order: readonly string[] = [];
	/** The page as that has left it: any other change ends it. */
	#ordered = $state.raw<object | null>(null);
	#isOrdered = false;

	get pressed(): readonly string[] | null {
		return this.#view.canArrange && edits.stateOf(this.#view.page) === this.#ordered
			? this.#pressed
			: null;
	}

	/** Have the regions put in order: they are pressed as they are to be read. */
	start(): void {
		this.#view.clear();
		this.#before = this.#view.page.groups.map(({ id }) => id);
		this.#order = this.#before;
		this.#ordered = edits.stateOf(this.#view.page);
		this.#isOrdered = false;
		this.#pressed = [];
	}

	/** This one is the next; or none of those with a place, where it was one. */
	press(group: string): void {
		const { pressed } = this;
		if (!pressed) return;
		const isOne = pressed.includes(group);
		this.#setOrder(isOne ? pressed.filter((id) => id !== group) : [...pressed, group]);
	}

	/** Column by column, each from its top. Those whose place nobody knows come last. */
	byPlace(): void {
		const { groups } = this.#view.page;
		const placed = groups.flatMap(({ id, rect }) => (rect ? { id, rect } : []));
		this.#order = readingOrder(placed.map(({ rect }) => rect)).map((i) => placed[i]!.id);
		this.#setOrder([]);
	}

	#setOrder(pressed: readonly string[]): void {
		const others = this.#order.filter((id) => !pressed.includes(id));
		const last = this.#isOrdered ? edits.last(this.#view.page) : undefined;
		edits.order(this.#view.page, [...pressed, ...others], last);
		this.#ordered = edits.stateOf(this.#view.page);
		this.#isOrdered = true;
		this.#pressed = pressed;
	}

	/** `isKept`: they stay so. Else they are as before. */
	end(isKept: boolean): void {
		const isAsBefore = this.#view.page.groups.every(({ id }, i) => id === this.#before[i]);
		if ((!isKept || isAsBefore) && this.#isOrdered && this.pressed) edits.undo(this.#view.page);
		this.#pressed = null;
	}

	constructor(view: OrderedView) {
		this.#view = view;
	}
}
