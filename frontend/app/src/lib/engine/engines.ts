/** What can read a page: the models that run in this browser, and the servers a person may connect. */
import {
	FINDER_NETWORKS,
	finderWeights,
	PAGE_READERS,
	SAGA,
	SMALL,
	PICTURE_KINDS_FILES,
	PICTURE_MEANING_FILES,
	PICTURE_WORDS_FILE,
	TAGGER_FILES,
} from '@ra-atr/reading';
import {
	FORMER_FILES,
	MODEL_PROFILES,
	getModelUrls,
	type Kind,
	type Licence,
	type ModelProfile,
	type ModelProfileId,
} from '#lib/model-config.ts';
import { bytesOf, forget, howMuchIsKept, keptText } from '#lib/model-cache.ts';
import type { PackConfig } from '#lib/minicpm/pack.ts';
import { PAGE_MODELS, type PageModel, type PageModelId } from '#lib/reader-config.ts';
import { bytesOfPack, forgetPack, howMuchOfPack, type HowMuch } from '#lib/reader/pack-files.ts';

/**
 * `server`: this project's GPU server; `endpoint`: any server with the page reader's model behind the OpenAI API;
 * `model-server`: any server that speaks the model protocol; `claude`: Anthropic, with a key of the person's own.
 */
export type BrowserEngineId = PageModelId | ModelProfileId;
export type EngineId = BrowserEngineId | 'server' | 'endpoint' | 'model-server' | 'claude';

export interface BrowserEngine {
	id: BrowserEngineId;
	name: { en: string; sv: string };
	kind: Kind;
	/** The one to take for such pages, for whoever has no reason to take another. */
	isAdvised?: boolean;
	/** How it reads, and in what it differs from the others for such pages. */
	about: { en: string; sv: string };
	/** Its repository on Hugging Face, whose page says who made it, how well it reads and what its licence is. */
	repo: string;
	licence: Licence;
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
	kind: profile.kind,
	about: profile.description,
	repo: profile.repo,
	licence: profile.licence,
	gives: 'lines',
	card: profile.reader === 'minicpm' ? profile.card : undefined,
	processor: profile.reader === 'trocr' ? profile.processor : undefined,
	megabytes: Object.values(profile.modelSizes).reduce((sum, size) => sum + size, 0),
}));

/** It has the same name in every language. */
const named = (id: PageModelId): Pick<BrowserEngine, 'name' | 'repo' | 'licence'> => {
	const { name, repo } = PAGE_READERS[id];
	return { name: { en: name, sv: name }, repo, licence: 'OpenMDW-1.1' };
};

export const BROWSER_ENGINES: readonly BrowserEngine[] = [
	{
		id: 'page-reader',
		...named('page-reader'),
		kind: 'handwriting',
		isAdvised: true,
		about: {
			en: 'Reads the whole page: text in reading order, headings and tables.',
			sv: 'Läser hela sidan: text i läsordning, rubriker och tabeller.',
		},
		gives: 'blocks',
		card: { least: 2.4, most: 5.8 },
		processor: { memory: 5, minutes: 2 },
		megabytes: PAGE_MODELS['page-reader'].megabytes,
	},
	{
		id: 'print-reader',
		...named('print-reader'),
		kind: 'print',
		about: {
			en: 'Reads the whole page: text in reading order, headings, tables and formulas.',
			sv: 'Läser hela sidan: text i läsordning, rubriker, tabeller och formler.',
		},
		gives: 'blocks',
		card: { least: 2.4, most: 5.3 },
		megabytes: PAGE_MODELS['print-reader'].megabytes,
	},
	...profiles,
];

/** The choice among them: whoever comes to it knows what pages they have, and not yet what the models are. */
export const ENGINES_BY_KIND = (['handwriting', 'print', 'medieval'] as const).map((kind) => ({
	kind,
	models: BROWSER_ENGINES.filter((model) => model.kind === kind),
}));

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

/** A model that takes room on this computer: one that can be chosen, or one that the app has besides. */
export interface ModelHere {
	name: { en: string; sv: string } | 'tags' | 'meaning' | 'finders' | 'pictures' | 'likeness';
	bytes: number;
}

/**
 * All of them, with what is here of a download that broke off. What finds the regions and lines is there once for all
 * the models that read line by line, and stands by itself.
 */
export async function modelsHere(): Promise<ModelHere[]> {
	const finders = new Set(FINDER_NETWORKS.flatMap((network) => finderWeights(network)?.url ?? []));
	for (const profile of Object.values(MODEL_PROFILES)) {
		const { yolo, layout } = getModelUrls(profile);
		finders.add(yolo).add(layout);
	}
	const own = async ({ id }: BrowserEngine): Promise<number> => {
		const reader = pageModel(id);
		if (reader) return bytesOfPack(reader.store);
		const files = (await filesOf(MODEL_PROFILES[id as ModelProfileId])) ?? [];
		return bytesOf(files.filter((url) => !finders.has(url)));
	};
	const all = await Promise.all([
		...BROWSER_ENGINES.map(async (engine) => ({ name: engine.name, bytes: await own(engine) })),
		...Object.entries({
			tags: Object.values(TAGGER_FILES),
			meaning: [SAGA, SMALL].flatMap(({ files }) => Object.values(files)),
			finders: [...finders],
			pictures: Object.values(PICTURE_KINDS_FILES),
			likeness: [...Object.values(PICTURE_MEANING_FILES), PICTURE_WORDS_FILE],
		} as const).map(async ([name, files]) => ({
			name: name as 'tags' | 'meaning' | 'finders' | 'pictures' | 'likeness',
			bytes: await bytesOf(files),
		})),
	]);
	return all.filter(({ bytes }) => bytes > 0);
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
