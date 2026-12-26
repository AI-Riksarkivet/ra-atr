/**
 * What the chat's model has shown in this reader. No chat passes such a wish on to an app: the reader asks the server for
 * it, on and on, and says with its next question what came of the last one.
 */
import { tick } from 'svelte';
import { ORDER, orderSchema, type Shown, type Wanted } from '../src/wire.ts';
import type { Session, Tools } from './session.svelte.ts';

/** What is said of a wish, and whether nothing came of it. */
export type Said = Omit<Shown, 'id'>;

/** The first name stands in the chat for good; the later ones are of what was read here, which the model is told of. */
const MOST_NAMES = 20;
/** Where no answer comes: so long until the next question, twice as long after each more, and so many of them. */
const PAUSE_MS = 2000;
const MOST_FAILURES = 6;

const refused = (text: string): Said => ({ text, isError: true });

export class Steering {
	#tools: Pick<Tools, 'call'>;
	#session: Session;
	#names: string[] = [];
	/** Shows it on the scan that is open; null while none is. */
	#pages: ((wanted: Wanted) => Said) | null = null;
	/** Somebody may see what is shown. */
	#isOn = false;
	#isAsking = false;
	/** Ends the question that is open. */
	#question: AbortController | null = null;
	/** What came of the last order, until the server has it. */
	#shown: Shown | undefined;

	constructor(tools: Pick<Tools, 'call'>, session: Session) {
		this.#tools = tools;
		this.#session = session;
		session.onnamed = (name) => this.#take(name);
	}

	/** The open scan says how something is shown on it, until it calls what this gives. */
	offer(show: (wanted: Wanted) => Said): () => void {
		this.#pages = show;
		return () => {
			if (this.#pages === show) this.#pages = null;
		};
	}

	start(): void {
		this.#isOn = true;
		void this.#askOn();
	}

	stop(): void {
		this.#isOn = false;
		this.#question?.abort();
	}

	/** The model knows the reader by one more name. */
	#take(name: string): void {
		if (this.#names.includes(name)) return;
		const [first = name, ...others] = this.#names;
		this.#names = [...new Set([first, ...others.slice(2 - MOST_NAMES), name])];
		// The question that is open does not say it.
		this.#question?.abort();
		void this.#askOn();
	}

	async #askOn(): Promise<void> {
		if (this.#isAsking) return;
		this.#isAsking = true;
		let failures = 0;
		while (this.#isOn && this.#names.length > 0 && failures < MOST_FAILURES) {
			const { signal } = (this.#question = new AbortController());
			try {
				const asked = { names: this.#names, shown: this.#shown };
				const { isError, _meta } = await this.#tools.call('what_to_show', asked, signal);
				const { data } = orderSchema.safeParse(_meta?.[ORDER]);
				if (isError || !data || data.isOver) this.#isOn = false;
				else if (!data.order) this.#shown = undefined;
				// What came of it did not arrive: it is said once more.
				else if (data.order.id !== this.#shown?.id) await this.#carryOut(data.order);
				failures = 0;
			} catch (error) {
				// It was ended to ask another one, or none.
				if (signal.aborted) continue;
				console.warn(error);
				await new Promise((resolve) => setTimeout(resolve, PAUSE_MS * 2 ** failures++));
			}
		}
		this.#isAsking = false;
	}

	async #carryOut({ id, wanted }: { id: number; wanted: Wanted }): Promise<void> {
		this.#shown = { id, ...(await this.show(wanted)) };
	}

	async show(wanted: Wanted): Promise<Said> {
		const { shown, last } = this.#session;
		if (shown.is === 'reading')
			return refused(
				'The user is having another scan read in this reader now. Try again when that is done.',
			);
		if (!last)
			return refused(
				'No page is open in this reader. read_page opens a scan in a reader of its own.',
			);
		// Whatever lies over the page goes.
		if (shown.is !== 'page') this.#session.stop();
		const { asked, reading } = last;
		const { scan, pages } = reading;
		const { volume } = scan;
		const isOther = wanted.scan !== undefined && wanted.scan !== volume?.scan;
		if (isOther && !volume)
			return refused(`${scan.name} is a single picture: there is no other scan to go to from it.`);
		const isCut = pages.some(({ side }) => side);
		const isMissing = !!wanted.side && isCut && !pages.some(({ side }) => side === wanted.side);
		let text = '';
		if (isOther || isMissing) {
			const source = volume?.id ?? scan.name;
			const read = await this.#session.open({
				source,
				scan: wanted.scan ?? volume?.scan,
				picture: asked?.picture,
			});
			if (read === null) return refused(this.#whyNot());
			text = read;
		}
		// The page may only be about to be shown.
		await tick();
		const said = this.#pages?.(wanted) ?? refused('The reader was closed.');
		return text ? { ...said, text: `${said.text}\n\n${text}` } : said;
	}

	/** The model is told why, and the user has the page again that was open: it was not they who asked for the other. */
	#whyNot(): string {
		const { shown } = this.#session;
		if (shown.is !== 'failure')
			return 'It was not read: the user has gone on to something else in the reader.';
		this.#session.stop();
		return `It could not be read. ${shown.why ?? 'The chat did not bring an answer.'}`;
	}
}
