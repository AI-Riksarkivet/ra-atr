/** What is drawn over the pages, and how. It is kept between visits where the chat lets an app keep something. */
import type { MarkLook } from '@ra-atr/page-viewer';
import { marksFrom, type KeptMarks, type Marks } from '@ra-atr/page-viewer/light';

const KEY = 'ra-atr-marks';

/** Most chats give an app no storage: there it starts as designed every time. */
function kept(): KeptMarks {
	try {
		return marksFrom(JSON.parse(localStorage.getItem(KEY) ?? 'null'));
	} catch {
		return marksFrom(null);
	}
}

export class Look {
	#kept = $state.raw<KeptMarks>(kept());
	/** Nothing at all is drawn over the page. */
	bare = $state(false);

	/** Holds until the app is closed: the chat's model asks for it, and it is not the person's own choice. */
	lend(changed: Partial<KeptMarks>): void {
		this.#kept = { ...this.#kept, ...changed };
	}

	#keep(changed: Partial<KeptMarks>): void {
		this.lend(changed);
		const { look, ...rest } = this.#kept;
		try {
			localStorage.setItem(KEY, JSON.stringify({ ...rest, ...look }));
		} catch {
			// It holds until the app is closed.
		}
	}

	get marks(): Marks {
		return this.#kept.marks;
	}
	set marks(marks: Marks) {
		this.#keep({ marks });
	}

	get look(): MarkLook {
		return this.#kept.look;
	}
	set look(look: MarkLook) {
		this.#keep({ look });
	}

	/** The colours that the person keeps among the swatches. */
	get own(): string[] {
		return this.#kept.own;
	}
	set own(own: string[]) {
		this.#keep({ own });
	}
}
