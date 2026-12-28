/** What can read a page: the models that run in this browser, and the servers a person may connect. */
import { PAGE_READERS } from '@ra-atr/reading';
import {
	FOR_HANDWRITING,
	FORMER_FILES,
	MODEL_PROFILES,
	getModelUrls,
	type ModelProfile,
	type ModelProfileId,
} from '#lib/model-config.ts';
import { forget, howMuchIsKept, keptText } from '#lib/model-cache.ts';
import type { PackConfig } from '#lib/minicpm/pack.ts';
import { PAGE_MODELS, type PageModel, type PageModelId } from '#lib/reader-config.ts';
import { forgetPack, howMuchOfPack, type HowMuch } from '#lib/reader/pack-files.ts';

/**
 * `server`: this project's GPU server; `endpoint`: any server with the page reader's model behind the OpenAI API;
 * `model-server`: any server that speaks the model protocol.
 */
export type BrowserEngineId = PageModelId | ModelProfileId;
export type EngineId = BrowserEngineId | 'server' | 'endpoint' | 'model-server';

export interface BrowserEngine {
	id: BrowserEngineId;
	name: { en: string; sv: string };
	/** What it is made to read, in words that go on after its name: `for print`. */
	reads: { en: string; sv: string };
	about: { en: string; sv: string };
	/** `blocks`: the page's blocks in reading order with their class; `lines`: every line with its place. */
	gives: 'blocks' | 'lines';
	/**
	 * On a graphics card: the gigabytes that it takes of its memory while it reads, where the card is slow or has little,
	 * and where it is fast and has plenty. Unset: it uses none.
	 */
	card?: { least: number; most: number };
	/**
	 * On the processor: the gigabytes that it takes of the computer's memory, and the minutes for a page of 32 lines on
	 * four cores. Unset: it does not run there.
	 */
	processor?: { memory: number; minutes: number };
	/** The download, in megabytes. */
	megabytes: number;
}

const profiles: readonly BrowserEngine[] = Object.values(MODEL_PROFILES).map((profile) => ({
	id: profile.id,
	name: profile.name,
	reads: profile.reads,
	about: profile.description,
	gives: 'lines',
	card: profile.reader === 'minicpm' ? profile.card : undefined,
	processor: profile.reader === 'trocr' ? profile.processor : undefined,
	megabytes: Object.values(profile.modelSizes).reduce((sum, size) => sum + size, 0),
}));

/** It has the same name in every language. */
const named = (id: PageModelId): BrowserEngine['name'] => {
	const { name } = PAGE_READERS[id];
	return { en: name, sv: name };
};

export const BROWSER_ENGINES: readonly BrowserEngine[] = [
	{
		id: 'page-reader',
		name: named('page-reader'),
		reads: FOR_HANDWRITING,
		about: {
			en: 'Swedish, 17th–19th century. Reads the whole page at once: text in reading order, headings, tables, and where each word is.',
			sv: 'Svenska, 1600–1800-talet. Läser hela sidan på en gång: text i läsordning, rubriker, tabeller och var varje ord står.',
		},
		gives: 'blocks',
		card: { least: 2.5, most: 5.1 },
		processor: { memory: 5, minutes: 2 },
		megabytes: PAGE_MODELS['page-reader'].megabytes,
	},
	{
		id: 'print-reader',
		name: named('print-reader'),
		reads: { en: 'for print', sv: 'för tryck' },
		about: {
			en: 'Printed and typed pages in many languages, with tables and formulas. Reads the whole page at once, as Swemotron-HTR does.',
			sv: 'Tryckta och maskinskrivna sidor på många språk, med tabeller och formler. Läser hela sidan på en gång, som Swemotron-HTR.',
		},
		gives: 'blocks',
		card: { least: 2.8, most: 5.2 },
		megabytes: PAGE_MODELS['print-reader'].megabytes,
	},
	...profiles,
];

const pageModel = (id: BrowserEngineId): PageModel | undefined =>
	id in PAGE_MODELS ? PAGE_MODELS[id as PageModelId] : undefined;

export const browserEngine = (id: EngineId): BrowserEngine | undefined =>
	BROWSER_ENGINES.find((engine) => engine.id === id);

/** The addresses of a profile's files, as far as they are known: a MiniCPM pack lists its own. */
async function filesOf(profile: ModelProfile): Promise<string[] | null> {
	const { yolo, layout, encoder, decoder, tokenizer } = getModelUrls(profile);
	if (profile.reader !== 'minicpm') return [yolo, layout, encoder, decoder, tokenizer];
	const config = `${profile.baseUrl}/config.json`;
	const kept = await keptText(config);
	if (!kept) return null;
	const { files } = JSON.parse(kept) as PackConfig;
	const names = [...Object.values(files.vision), ...Object.values(files.decoder), files.embed];
	return [
		yolo,
		layout,
		config,
		...[...names, files.tokenizer].map((name) => `${profile.baseUrl}/${name}`),
	];
}

/**
 * How much of the engine is in this browser: all of it, so that it starts without a download, or what is left of a
 * download that broke off. A file that another whole engine here needs too does not count as something left.
 */
export async function keptOf(id: BrowserEngineId): Promise<HowMuch> {
	try {
		const reader = pageModel(id);
		if (reader) return await howMuchOfPack(reader.store, reader.megabytes * 1e6, reader.files);
		const files = await filesOf(MODEL_PROFILES[id as ModelProfileId]);
		if (files === null) return 'none';
		if ((await howMuchIsKept(files)) === 'all') return 'all';
		return (await howMuchIsKept(await filesOnlyOf(id as ModelProfileId))) === 'none'
			? 'none'
			: 'some';
	} catch {
		// This browser keeps nothing.
		return 'none';
	}
}

/** Remove what an earlier version of the app has left in this browser, if it keeps anything at all. */
export const forgetFormer = (): Promise<void> => forget(FORMER_FILES).catch(() => {});

/** Remove the engine's files from this browser; the detection models stay while another profile needs them. */
export async function forgetFiles(id: BrowserEngineId): Promise<void> {
	const reader = pageModel(id);
	await (reader ? forgetPack(reader.store) : forget(await filesOnlyOf(id as ModelProfileId)));
}

/** The files of a profile that no other profile kept here needs. */
async function filesOnlyOf(id: ModelProfileId): Promise<string[]> {
	const files = (await filesOf(MODEL_PROFILES[id])) ?? [];
	const others = await Promise.all(
		Object.values(MODEL_PROFILES).map(async (profile) => {
			const theirs = profile.id === id ? null : await filesOf(profile);
			return theirs && (await howMuchIsKept(theirs)) === 'all' ? theirs : [];
		}),
	);
	const needed = new Set(others.flat());
	return files.filter((url) => !needed.has(url));
}
