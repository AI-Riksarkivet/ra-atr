/**
 * What reads the pages: one of the models that run in this browser, or a server with a graphics card that the person
 * has connected. One is chosen at a time. It is loaded when it is first needed (`ready`), and choosing another frees
 * what the one before held.
 */
import { isTauri } from '@tauri-apps/api/core';
import {
	askLeave,
	asksFirst,
	CLAUDE,
	claudeReader,
	costOf,
	EndpointError,
	endpointReader,
	mannerOf,
	protocolReader,
	readerAmong,
	servedAt,
	tryClaude,
	wordsFor,
	type EndpointProblem,
	type EndpointReader,
	type OwnPrompt,
	type ProtocolReader,
	type ServedModel,
	type Used,
	type Words,
} from '@ra-atr/reading';
import { windowStays } from '#lib/closing.ts';
import { getLocale, t } from '#lib/i18n.svelte.ts';
import { findGpuServer, LOCAL_GPU_SERVERS, useGpuServer } from '#lib/gpu-client.ts';
import { library } from '#lib/library/library.svelte.ts';
import * as pictures from '#lib/library/pictures.ts';
import { note, type Facts } from '#lib/log/note.ts';
import { timeSteps } from '#lib/log/steps.svelte.ts';
import { MODEL_PROFILES, type ModelProfileId } from '#lib/model-config.ts';
import { PageReaderState } from '#lib/reader-state.svelte.ts';
import { PAGE_MODELS, type PageModelId } from '#lib/reader-config.ts';
import type { HowMuch } from '#lib/reader/pack-files.ts';
import { hasRoomFor } from '#lib/webgpu.ts';
import { HTRWorkerState } from '#lib/worker-state.svelte.ts';
import { Absence } from './absence.svelte.ts';
import {
	BROWSER_ENGINES,
	browserEngine,
	forgetFiles,
	forgetFormer,
	keptOf,
	type BrowserEngine,
	type BrowserEngineId,
	type EngineId,
} from './engines.ts';
import { failureOf, type Failure, type Trouble } from './failure.ts';
import { fitOf, thisComputer, type Computer, type Fit } from './fit.ts';
import { remembered, type Connection } from './remembered.ts';
import { watchScreen } from './standstill.ts';

/**
 * `asking`: without a graphics card this engine is slow and takes gigabytes of memory, and it loads when the person
 * has said that this is all right (`answer`). `away`: its server does not answer for a while, or the network that its
 * files come over is gone. It is tried again by itself until it reads.
 */
export type EnginePhase = 'off' | 'asking' | 'loading' | 'away' | 'ready' | 'failed';

export interface LoadProgress {
	/** What is happening, in words. */
	step: string;
	/** 0 to 100; null for a step that cannot be measured. */
	percent: number | null;
	/** Megabytes that are here, and all of them. */
	done?: number;
	total?: number;
	/** The steps of the load in their order, and the one it is at. */
	steps: readonly { id: LoadStepId; label: string }[];
	at: LoadStepId | null;
}

type LoadStepId = 'selfcheck' | 'download' | 'session' | 'warmup';

/** What a model on a server is asked now, and what it is asked unless a person writes something else. */
export interface Asked {
	words: string;
	usual: Words;
	/** What of it the person has chosen, for the record of a reading; undefined: nothing. */
	own: OwnPrompt | undefined;
}

function askedOf(model: ServedModel): Asked | null {
	const kept = remembered.promptFor(model.name);
	if (kept === null) return null;
	const own = mannerOf(model, kept).own;
	const usual = wordsFor(model, own?.asRegions);
	return usual && { words: own?.words ?? usual.words, usual, own };
}

/** Pages that a server with a page reader is given at once, until it says that this is too much. */
const AT_ONCE = 4;

/** What is wrong with the computer, the network or a server, and not with the app or a model. */
const OUTSIDE: ReadonlySet<string> = new Set<EndpointProblem | Trouble>([
	'address',
	'insecure',
	'framed',
	'barred',
	'unreachable',
	'closed',
	'key',
	'busy',
	'answer',
	'claudeKey',
	'claudeAway',
	'graphics',
	'network',
]);

/** What passes by itself: nobody has to change anything before it is tried again. */
const PASSES: ReadonlySet<Trouble> = new Set(['unreachable', 'busy', 'claudeAway', 'network']);
/** And what does with a server that has let the app in before: something in front of it answers while it is gone. */
const STANDS_IN: ReadonlySet<Trouble> = new Set(['closed', 'answer']);

class Engine {
	/** The line pipeline: regions, lines, then the text of each line. */
	readonly lines = new HTRWorkerState();
	/** The page reader: a whole page at once, as blocks. */
	readonly blocks = new PageReaderState({
		document: (id) => library.page(id),
		image: async (id) => {
			const page = library.page(id);
			return page ? library.picture(page) : null;
		},
		changed: (id) => {
			const page = library.page(id);
			if (page) library.changed(page);
		},
	});

	id = $state<EngineId>(remembered.claudeKey ? 'claude' : (remembered.engine ?? 'page-reader'));
	phase = $state<EnginePhase>('off');
	/** Why it cannot read, while `failed` or `away`. */
	failure = $state.raw<Failure | null>(null);
	/** Since when it is `away`, and when it is tried again. */
	absence = $state.raw<Absence | null>(null);
	/** The connection over which the server has answered on this visit. */
	#served: Connection | null = null;
	/** What there is to read with on this computer; null until the browser has answered. */
	computer = $state.raw<Computer | null>(null);
	/** The models whose files are all in this browser. */
	kept = $state.raw<ReadonlySet<BrowserEngineId>>(new Set());
	/** Those that some of is here, left from a download that broke off. */
	begun = $state.raw<ReadonlySet<BrowserEngineId>>(new Set());
	/** Those that were downloaded in a version that the app no longer reads with. */
	former = $state.raw<ReadonlySet<BrowserEngineId>>(new Set());
	/** The server that reads, or the one that read last. */
	connection = $state.raw<Connection | null>(remembered.connection);
	/** The browser may be asking the person whether the app may reach the server that is being connected. */
	browserAsks = $state(false);
	/** The models that the connected server offers, of which one reads. */
	offered = $state.raw<readonly ServedModel[]>([]);
	/** The model that reads on a server with the model protocol; null for every other engine. */
	served = $state.raw<ProtocolReader | null>(null);
	/**
	 * What the model on a server is asked, where a person can say it. Null for the page readers of this project, which
	 * know no words but their own, and for every other engine.
	 */
	asked = $state.raw<Asked | null>(null);

	/** The pages that Claude has read to the end on this visit, and what they cost by Anthropic's prices, in dollars. */
	spent = $state.raw({ pages: 0, dollars: 0 });

	/** For a browser that keeps nothing, not even for the visit. */
	#claudeKey = remembered.claudeKey ?? '';

	/** What reads on a server that has OpenAI's API. */
	#endpoint: EndpointReader | null = null;

	/** Counts up with every `letGo`: what was begun under another number has lost its engine. */
	round = 0;
	/** What `atOnce` is for a server with a page reader: less, once it has said that this is too much. */
	#atOnce = $state(AT_ONCE);
	/** So many questions the server is too busy for now. Each is asked again by and by. */
	#refused = $state(0);

	/**
	 * Every choice of what reads has a number. A server takes its time to answer, and what was chosen after it and
	 * carried out since then holds against its answer.
	 */
	#choices = 0;
	/** The number of the choice that was carried out last. */
	#holds = 0;

	#loading: Promise<boolean> | null = null;
	#asked: ((yes: boolean) => void) | null = null;
	#slowIsFine = false;
	/** It was started for the server of the last visit, and nobody has wanted to read yet. */
	#unasked = $state(false);

	/**
	 * How it does, as far as the pages tell of it. That the server of the last visit does not answer is said there once
	 * somebody wants to read: a person who came to look and to search has no use for it.
	 */
	readonly told: EnginePhase = $derived(this.#unasked ? 'off' : this.phase);

	/** Null for a server. */
	readonly model: BrowserEngine | null = $derived(browserEngine(this.id) ?? null);
	/** How well the model goes with this computer; null for a server, and until the browser has answered. */
	readonly fit: Fit | null = $derived(
		this.model && this.computer && fitOf(this.model, this.computer),
	);
	/** Blocks in reading order, or lines with their places. */
	readonly gives: 'blocks' | 'lines' = $derived(
		this.model?.gives ?? (this.id === 'endpoint' || this.id === 'claude' ? 'blocks' : 'lines'),
	);
	readonly name: string = $derived(
		this.model?.name[getLocale()] ??
			(this.id === 'claude' ? CLAUDE.name : this.connection?.name || t('engine.server')),
	);
	/**
	 * The name for the record of what it reads, in exports: one by which others find the model, or the one that the server
	 * has for it.
	 */
	readonly recordName: string = $derived(
		PAGE_MODELS[this.id as PageModelId]?.repo ??
			this.model?.name.en ??
			(this.id === 'claude' ? CLAUDE.model : undefined) ??
			[(this.id === 'endpoint' && this.connection?.model) || this.name, this.served?.version]
				.filter(Boolean)
				.join(' '),
	);
	/** What it is and what it runs on, for a note: nothing of where a person's server is, or of what they call it. */
	readonly facts: Facts = $derived({
		engine: this.model?.name.en ?? this.id,
		on: this.fit?.on ?? 'server',
	});
	/**
	 * So many pages it reads at once. A model on this computer has its hands full with one, and so has a server that finds
	 * the lines of a page before it reads them; one with a page reader does more the more it is given.
	 */
	readonly atOnce: number = $derived(this.id === 'endpoint' ? this.#atOnce : 1);
	/** It has too much to do, or cannot read yet, and is asked again by and by. */
	readonly serverIsBusy: boolean = $derived(this.#refused > 0);

	/** Once, when the app starts: see what this browser can do, and take up the connection of the last visit. */
	async start(): Promise<void> {
		void this.#lookForKept();
		void forgetFormer();
		this.computer = await thisComputer();
		if (!this.model) {
			// A question from the browser is for when the person has asked for something.
			if (this.id !== 'claude' && (await asksFirst(this.connection?.address ?? ''))) return;
			this.#unasked = true;
			await this.#begin();
		} else if (!remembered.engine) await this.#findLocalServer();
	}

	/** Choose a model to read with; it is loaded when it is needed. */
	select(id: BrowserEngineId): void {
		// The one that is chosen already is chosen again over a server that has not answered yet.
		this.#holds = ++this.#choices;
		if (id === this.id) return;
		this.unload();
		this.id = id;
		remembered.engine = id;
		remembered.claudeKey = null;
	}

	get #reads(): boolean {
		return this.phase === 'ready';
	}

	/** Load the engine unless it is loaded, and say whether it can read. */
	ready(): Promise<boolean> {
		this.#unasked = false;
		return this.#begin();
	}

	#begin(): Promise<boolean> {
		if (this.#reads) return Promise.resolve(true);
		if (this.#loading) return this.#loading;
		const loading = this.#load().finally(() => {
			if (this.#loading === loading) this.#loading = null;
			void this.#lookForKept();
		});
		this.#loading = loading;
		return loading;
	}

	/** Load it, and once more each time that it is only away, until it reads or is given up. Says whether it reads. */
	async #load(): Promise<boolean> {
		this.failure = null;
		while (true) {
			const broken = await this.#tryToLoad();
			// Another may have been chosen meanwhile, and may read already.
			if (!broken) return this.#reads;
			const { failure, error } = broken;
			if (!this.#passes(failure)) {
				this.fail(failure, error);
				return false;
			}
			if (!(await this.#stayAway(failure, error))) return this.#reads;
		}
	}

	/** What is in the way of it, with what was thrown; null where it reads, or was given up. */
	async #tryToLoad(): Promise<{ failure: Failure; error?: unknown } | null> {
		const { model } = this;
		if (this.id === 'claude') {
			if (this.phase !== 'away') this.phase = 'loading';
			const problem = await this.#connectClaude(this.#claudeKey, this.#holds);
			return problem && { failure: { trouble: problem, detail: '' } };
		}
		if (!model) {
			const { address = '', key, model: name } = this.connection ?? {};
			if (this.phase !== 'away') this.phase = 'loading';
			const problem = await this.#connectAndKeep(address, key, name, this.#holds);
			return problem && { failure: { trouble: problem, detail: address } };
		}
		const round = this.round;
		this.computer ??= await thisComputer();
		if (round !== this.round) return null;
		const { on } = fitOf(model, this.computer);
		if (!on) return { failure: { trouble: 'graphics', detail: '' } };
		// A no is also the answer when the model is given up.
		if (on === 'processor' && model.card && !(await this.#ask())) return null;
		this.phase = 'loading';
		const hasRoom = on === 'processor' || (await this.#hasRoomFor(model));
		if (round !== this.round) return null;
		if (!hasRoom) return { failure: { trouble: 'memory', detail: '' } };
		const began = performance.now();
		const steps = timeSteps(() => this.progress.at);
		const standstill = watchScreen(on);
		try {
			if (model.gives === 'blocks') await this.blocks.load(PAGE_MODELS[model.id as PageModelId]);
			else await this.lines.loadModels(MODEL_PROFILES[model.id as ModelProfileId]);
			if (round !== this.round) return null;
			this.phase = 'ready';
			this.failure = this.absence = null;
			remembered.engine = model.id;
			const took = performance.now() - began;
			note('info', 'engine.start', 'A model was started', {
				facts: {
					...this.facts,
					...(model.gives === 'blocks' && this.#pickedFor()),
					...standstill(),
				},
				took,
				steps: steps(),
			});
			return null;
		} catch (error) {
			// A worker that starts while the person leaves is cut off, which is no fault of the model.
			await windowStays();
			return round === this.round ? { failure: failureOf(error as Error), error } : null;
		} finally {
			steps();
			standstill();
		}
	}

	/** Whether this passes, for somebody who waits for it. */
	#passes({ trouble }: Failure): boolean {
		if (!trouble || this.#unasked) return false;
		const hasServed = !this.model && this.connection === this.#served;
		return PASSES.has(trouble) || (hasServed && STANDS_IN.has(trouble));
	}

	/** It is away, and is left alone for a while. False when it was given up meanwhile, or something else was chosen. */
	#stayAway(failure: Failure, error: unknown): Promise<boolean> {
		if (!this.absence) this.#noteFailure(failure, error);
		const absence = this.absence ?? new Absence();
		const loading = this.#loading;
		// This is still the same one, and does not end with what is let go of.
		this.absence = null;
		this.letGo();
		// Whoever wants to read waits for this one still.
		this.#loading = loading;
		this.phase = 'away';
		this.failure = failure;
		this.absence = absence;
		return absence.wait();
	}

	/** What a page reader has picked for this graphics card, and the seconds that a whole page's picture takes there. */
	#pickedFor(): Facts {
		const { pack, speed } = this.blocks.client.loaded ?? {};
		return {
			...(pack && { pack }),
			...(speed && { imageSeconds: Math.round(speed.estimate * 10) / 10 }),
		};
	}

	/** Whether the graphics card has room for the model: looked at before that is downloaded for nothing. */
	async #hasRoomFor({ id, card }: BrowserEngine): Promise<boolean> {
		return !card || (await keptOf(id)) === 'all' || (await hasRoomFor(card.least * 1e9));
	}

	/** It cannot read, for this reason. What it holds is let go of, and it can be started again (`ready`). */
	fail(failure: Failure, error?: unknown): void {
		this.#noteFailure(failure, error);
		// A server that is still being connected was chosen after this one, and may answer.
		this.letGo();
		this.phase = 'failed';
		this.failure = failure;
	}

	#noteFailure(failure: Failure, error: unknown = failure.detail || undefined): void {
		const { trouble = 'unknown' } = failure;
		note(OUTSIDE.has(trouble) ? 'warning' : 'error', 'engine.fail', 'What reads has failed', {
			facts: { ...this.facts, trouble },
			// Of a server that is its address.
			...(this.model && { error }),
		});
	}

	#ask(): Promise<boolean> {
		if (this.#slowIsFine) return Promise.resolve(true);
		this.phase = 'asking';
		return new Promise((resolve) => {
			this.#asked = resolve;
		});
	}

	/** The person's word on a slow engine, while `asking` or before it is asked for; a yes holds for the visit. */
	answer(yes: boolean): void {
		this.#slowIsFine ||= yes;
		this.phase = 'off';
		this.#asked?.(yes);
		this.#asked = null;
	}

	/** The person wants none now: what reads is let go of, and a load or a connection under way is given up. */
	unload(): void {
		this.letGo();
		this.#holds = ++this.#choices;
	}

	/** Let go of the models' memory, or of the server. A server that is being connected comes in its place still. */
	letGo(): void {
		this.round++;
		this.#loading = null;
		this.absence?.end();
		this.absence = null;
		this.answer(false);
		this.lines.unload();
		this.blocks.unload();
		this.blocks.remote = this.#endpoint = null;
		this.served = null;
		this.offered = [];
		this.asked = null;
		useGpuServer('');
		this.failure = null;
	}

	/**
	 * Read on the server at `address` from now on, whichever kind of server answers there: with `model` where it is
	 * offered, else with the one that seems meant for pages. Null when it reads, or when something else was chosen before
	 * it answered; else what is in the way, and the engine that was chosen stays.
	 */
	async connect(address: string, key?: string, model?: string): Promise<EndpointProblem | null> {
		const problem = await this.#connectAndKeep(address, key, model);
		if (!problem) void this.#lookIfOurs();
		return problem;
	}

	/** `choice`: the number of the choice that it belongs to, where it is no new one. */
	async #connectAndKeep(
		address: string,
		key?: string,
		model?: string,
		choice = ++this.#choices,
	): Promise<EndpointProblem | null> {
		const problem = await this.#connect(address, key, model, choice);
		if (problem === 'overtaken') return null;
		if (problem) return problem;
		remembered.engine = this.id;
		remembered.connection = this.connection;
		remembered.claudeKey = null;
		return null;
	}

	/**
	 * Have Claude read from now on, with this key of the person's own. Null when it does, or when something else was
	 * chosen before Anthropic answered; else what is in the way, and what was chosen stays.
	 */
	connectClaude(key: string): Promise<EndpointProblem | null> {
		return this.#connectClaude(key, ++this.#choices);
	}

	async #connectClaude(key: string, choice: number): Promise<EndpointProblem | null> {
		const problem = await tryClaude(key).then(
			() => null,
			(error: unknown) => (error instanceof EndpointError ? error.problem : ('answer' as const)),
		);
		if (choice < this.#holds) return null;
		if (problem) return problem;
		this.#holds = choice;
		this.letGo();
		this.id = 'claude';
		this.#claudeKey = remembered.claudeKey = key;
		const onused = (used: Used) => {
			const { pages, dollars } = this.spent;
			this.spent = { pages: pages + 1, dollars: dollars + costOf(used) };
		};
		this.blocks.remote = claudeReader({ key, onused }, pictures);
		this.#serves();
		return null;
	}

	/** Claude reads no more, and its key is forgotten: what was chosen before it is chosen again. */
	leaveClaude(): void {
		this.unload();
		this.#claudeKey = '';
		remembered.claudeKey = null;
		this.id = remembered.engine ?? 'page-reader';
	}

	async #connect(
		address: string,
		key: string | undefined,
		wanted: string | undefined,
		choice: number,
	): Promise<EndpointProblem | 'overtaken' | null> {
		// A path is behind this app's own address.
		const typed = address.trim();
		const at = typed && !/^(\/|https?:\/\/)/i.test(typed) ? `http://${typed}` : typed;
		this.browserAsks = await asksFirst(at);
		const problem = this.browserAsks ? await askLeave(at) : null;
		this.browserAsks = false;
		if (choice < this.#holds) return 'overtaken';
		if (problem) return problem;
		const [own, api] = await Promise.all([
			findGpuServer(at),
			servedAt(at, key).catch((error: unknown) => ({
				problem: error instanceof EndpointError ? error.problem : ('answer' as const),
			})),
		]);
		if (choice < this.#holds) return 'overtaken';
		if (own === null && 'problem' in api) return api.problem;
		this.#holds = choice;
		if (own !== null) {
			this.#readOnGpuServer(at, own);
		} else if ('models' in api) {
			this.letGo();
			const { kind, models } = api;
			const model = readerAmong(models, wanted)!;
			this.id = kind === 'protocol' ? 'model-server' : 'endpoint';
			this.offered = models;
			this.connection = { address: at, name: model.title, model: model.name, key };
			const onbusy = this.#onbusy;
			if (kind === 'protocol')
				this.served = protocolReader({ url: at, key, model, onbusy }, pictures);
			else {
				this.#atOnce = AT_ONCE;
				this.#readWith(model);
			}
			this.#serves();
		}
		return null;
	}

	readonly #onbusy = (isBusy: boolean): void => {
		this.#refused += isBusy ? 1 : -1;
		if (isBusy) this.#atOnce = Math.max(1, this.#atOnce - 1);
	};

	/** Have a model on the connected server read, asked what the person wants it to be asked. */
	#readWith({ name, root, ...model }: ServedModel): void {
		const { address: url = '', key } = this.connection ?? {};
		const prompt = remembered.promptFor(name) ?? undefined;
		const onbusy = this.#onbusy;
		this.#endpoint = endpointReader({ url, key, name, root, prompt, onbusy }, pictures);
		this.blocks.remote = this.#endpoint;
		this.asked = askedOf({ name, root, ...model });
	}

	/** Have the model on the server asked in these words, on this visit and later ones. */
	askIn(words: string): void {
		const isUsual = words === this.asked?.usual.words;
		this.#prompt(isUsual ? undefined : words, this.asked?.own?.asRegions);
	}

	/** Have it answer by the regions of a page, or no longer. One that is known has a form of its own. */
	askForRegions(isWanted: boolean): void {
		this.#prompt(this.asked?.own?.words, isWanted || undefined);
	}

	#prompt(words: string | undefined, asRegions: true | undefined): void {
		const model = this.offered.find(({ name }) => name === this.connection?.model);
		if (!model || !this.asked) return;
		const wanted = { ...(words !== undefined && { words }), ...(asRegions && { asRegions }) };
		remembered.keepPrompt(model.name, mannerOf(model, wanted).own);
		this.#readWith(model);
	}

	/**
	 * See whether a model under a name that tells nothing is a page reader of this project. Only when a person has just
	 * connected its server: some load a model into the graphics card as soon as they are asked anything.
	 */
	async #lookIfOurs(): Promise<void> {
		const [reader, { round }] = [this.#endpoint, this];
		const model = this.offered.find(({ name }) => name === this.connection?.model);
		if (!reader || !model || (wordsFor(model)?.isKnown ?? true)) return;
		const isOurs = await reader.isOurs(AbortSignal.timeout(60_000)).catch(() => null);
		// It does not say, or something else reads since. The same model may only be asked something else.
		if (isOurs === null || this.round !== round) return;
		const own = remembered.promptFor(model.name);
		remembered.keepPrompt(model.name, isOurs ? null : (own ?? undefined));
		this.asked = askedOf(model);
	}

	#readOnGpuServer(address: string, name: string): void {
		this.letGo();
		useGpuServer(address);
		this.id = 'server';
		this.connection = { address, name };
		this.#serves();
	}

	#serves(): void {
		this.phase = 'ready';
		this.#served = this.connection;
		note('info', 'engine.start', 'A server was connected', { facts: this.facts });
	}

	/**
	 * On the computer that runs this app its GPU server may be up, and is taken when nothing was ever chosen. It is
	 * looked for at every start and not remembered: found once, it may be off the next time.
	 */
	async #findLocalServer(): Promise<void> {
		if (!['localhost', '127.0.0.1'].includes(location.hostname) && !isTauri()) return;
		for (const address of LOCAL_GPU_SERVERS) {
			const name = await findGpuServer(address);
			if (name === null) continue;
			// It gives way to whatever was chosen or begun meanwhile, also to a server that has not answered yet.
			if (this.#choices === 0 && this.phase === 'off') this.#readOnGpuServer(address, name);
			return;
		}
	}

	async #lookForKept(): Promise<void> {
		const found = await Promise.all(
			BROWSER_ENGINES.map(async ({ id }) => ({ id, much: await keptOf(id) })),
		);
		const those = (much: HowMuch) =>
			new Set(found.filter((one) => one.much === much).map(({ id }) => id));
		this.kept = those('all');
		this.begun = those('some');
		this.former = those('former');
	}

	/** Remove a model's files from this browser. */
	async forget(id: BrowserEngineId): Promise<void> {
		if (id === this.id) this.letGo();
		await forgetFiles(id);
		await this.#lookForKept();
	}

	/** How far the load is, while `loading`. */
	readonly progress: LoadProgress = $derived.by(() => {
		if (!this.model) return { step: t('engine.connecting'), percent: null, steps: [], at: null };
		return this.gives === 'blocks' ? this.#blocksProgress() : this.#linesProgress(this.model);
	});

	#blocksProgress(): LoadProgress {
		const { step, bytes } = this.blocks.client.state;
		const at = READER_STEPS.find((id) => id === step) ?? null;
		const steps = READER_STEPS.map((id) => ({ id, label: t(`engine.step.${id}`) }));
		if (at === 'download' && bytes) {
			const { done, total, fromDisk } = bytes;
			// Before the first bytes have come: from where they will.
			const isHere = fromDisk || (done === 0 && this.kept.has(this.model!.id));
			return {
				step: t(isHere ? 'engine.opening' : 'reader.step.download'),
				percent: total > 0 ? Math.min(100, (100 * done) / total) : 0,
				done: done / 1e6,
				total: total / 1e6,
				steps,
				at,
			};
		}
		return {
			step: t(at ? `reader.step.${at}` : 'reader.starting'),
			percent: null,
			steps,
			at,
		};
	}

	#linesProgress({ id, megabytes }: BrowserEngine): LoadProgress {
		const { modelSizes: sizes } = MODEL_PROFILES[id as keyof typeof MODEL_PROFILES];
		const { modelProgress: percent } = this.lines;
		const done =
			((percent.layout ?? 0) * sizes.layout +
				(percent.yolo ?? 0) * sizes.yolo +
				(percent['trocr-encoder'] ?? 0) * sizes.encoder +
				(percent['trocr-decoder'] ?? 0) * sizes.decoder +
				(percent.tokenizer ?? 0) * sizes.tokenizer) /
			100;
		const all = (100 * done) / megabytes;
		const steps = PIPELINE_STEPS.map((id) => ({ id, label: t(`engine.step.${id}`) }));
		// Everything is here, and the models are being made ready.
		if (all > 99.9) return { step: t('reader.step.session'), percent: null, steps, at: 'session' };
		return {
			step: t(this.kept.has(id) ? 'engine.opening' : 'reader.step.download'),
			percent: all,
			done,
			total: megabytes,
			steps,
			at: 'download',
		};
	}
}

const READER_STEPS = ['selfcheck', 'download', 'session', 'warmup'] as const;
const PIPELINE_STEPS = ['download', 'session'] as const;

export const engine = new Engine();
