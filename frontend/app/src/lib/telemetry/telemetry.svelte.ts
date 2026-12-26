/**
 * Whoever runs the app may ask to be told what it does and what goes wrong, by naming a collector of theirs in
 * `telemetry.json`, a file beside the app. Nobody does as it is delivered. The person is told so at the first visit
 * (`tell.ts`), and can say no then, in the settings and in the log.
 */
import { asset } from '$app/paths';
import { on } from 'svelte/events';
import { flag, maybe, shape, text } from '#lib/as.ts';
import { keep, recall } from '#lib/kept.ts';
import { onNote, type Note } from '#lib/log/note.ts';
import type { Exporting } from './exporting.ts';

const KEY = 'ra-atr-telemetry';

/** `telemetry.json`. */
interface Asked {
	/** Where to, without `/v1/traces`: an address, or a path of the app's own site. */
	endpoint?: string;
	/** What to say of where this runs beside what the app knows, as in OpenTelemetry's OTEL_RESOURCE_ATTRIBUTES. */
	resourceAttributes?: string;
	/** Nothing is sent before the person has said yes. */
	askFirst?: boolean;
}

const asked = shape<Asked>({
	endpoint: maybe(text),
	resourceAttributes: maybe(text),
	askFirst: maybe(flag),
});

class Telemetry {
	#asked: Asked = {};
	#to = $state.raw<string | null>(null);
	#isOn = $state(false);
	#settled = Promise.withResolvers<void>();
	#stop = (): void => {};

	/** The site that is told; null where nobody has asked. */
	get to(): string | null {
		return this.#to;
	}

	get isOn(): boolean {
		return this.#isOn;
	}

	/** The person's word, which is kept. */
	set isOn(isOn: boolean) {
		keep(KEY, isOn ? 'yes' : 'no');
		this.#turn(isOn);
		this.#settled.resolve();
	}

	/** Whether the person has said yes or no. */
	get isSettled(): boolean {
		return recall(KEY) !== null;
	}

	/** Until they do, here or in another window. */
	get settled(): Promise<void> {
		return this.#settled.promise;
	}

	/** Find out whether anybody has asked, and tell them from the first note on. Once, before anything is noted. */
	async start(): Promise<void> {
		const early: Note[] = [];
		const stop = onNote((note) => void early.push(note));
		const found = await whatIsAsked();
		stop();
		if (!found?.endpoint) return;
		const to = URL.parse(found.endpoint, location.href);
		if (!to?.protocol.startsWith('http'))
			return console.warn(`telemetry.json: "${found.endpoint}" is no address to send to.`);

		this.#asked = { ...found, endpoint: to.href.replace(/\/$/, '') };
		this.#to = to.host;
		const isWished = () => (recall(KEY) ?? (found.askFirst ? 'no' : 'yes')) === 'yes';
		this.#turn(isWished(), early);
		// What is said in another window holds in this one, too.
		on(window, 'storage', ({ key }) => {
			if (key !== KEY) return;
			this.#turn(isWished());
			if (this.isSettled) this.#settled.resolve();
		});
	}

	/** `waiting`: what is to be told of what has been already. */
	#turn(isOn: boolean, waiting: Note[] = []): void {
		if (isOn === this.#isOn) return;
		this.#isOn = isOn;
		this.#stop();
		if (isOn) this.#stop = tellAll(this.#asked, waiting);
	}
}

export const telemetry = new Telemetry();

/** Tell of what waits and of all that is noted from now on, until the returned function is called. */
function tellAll({ endpoint = '', resourceAttributes = '' }: Asked, waiting: Note[]): () => void {
	let exporting: Exporting | undefined;
	let isOver = false;
	const stop = onNote((note) => {
		if (exporting) exporting.tell(note);
		else waiting.push(note);
	});
	void begin();
	return () => {
		isOver = true;
		stop();
		exporting?.stop();
	};

	async function begin(): Promise<void> {
		try {
			const [{ startExporting }, { aboutHere }] = await Promise.all([
				import('./exporting.ts'),
				import('./about.ts'),
			]);
			if (isOver) return;
			exporting = startExporting(endpoint, aboutHere(resourceAttributes));
			for (const note of waiting.splice(0)) exporting.tell(note);
		} catch (error) {
			// It is there for others: the person is not to be bothered with it.
			console.warn('What the app does cannot be told.', error);
			stop();
		}
	}
}

/** What `telemetry.json` says; null where it is not there or cannot be read. */
async function whatIsAsked(): Promise<Asked | null> {
	const answer = await fetch(asset('telemetry.json')).catch(() => null);
	// For a file that is not there a server may answer with the app's own page.
	if (!answer?.ok || !answer.headers.get('Content-Type')?.includes('json')) return null;
	try {
		return asked(await answer.json());
	} catch (error) {
		console.warn('telemetry.json cannot be read.', error);
		return null;
	}
}
