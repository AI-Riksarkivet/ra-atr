/** The choice of an engine, as this browser remembers it between visits. */
import { apiRoot, titleOf, type OwnPrompt } from '@ra-atr/reading';
import { keep, recall, recallJson } from '#lib/kept.ts';
import { DEFAULT_GPU_SERVER } from '#lib/model-config.ts';
import { browserEngine, type EngineId } from './engines.ts';

export interface Connection {
	/** Where the server is: an address, or a path behind this app's own. */
	address: string;
	/** Its graphics card, or what the model that it serves is called; '' where it does not say. */
	name: string;
	/** The model that reads there, by the name the server knows it by; unset for a server with but one way to read. */
	model?: string;
	/** Its key: kept for this visit only. */
	key?: string;
}

const ENGINE = 'ra-atr-model';
const ADDRESS = 'ra-atr-gpu-server-url';
const MODEL = 'ra-atr-endpoint-model';
const KEY = 'ra-atr-endpoint-key';
const PROMPTS = 'ra-atr-prompts';
const CLAUDE_KEY = 'ra-atr-claude-key';

const SERVERS: readonly EngineId[] = ['server', 'endpoint', 'model-server'];

const thisVisit = () => sessionStorage;

/** A key with the address of the server that it is for: other windows of the app share the address, and not the key. */
type KeptKey = Pick<Connection, 'address' | 'key'>;

const originOf = (address: string): string | null => {
	try {
		return new URL(apiRoot(address)).origin;
	} catch {
		return null;
	}
};

/** The key of the connection, for a form in which `typed` is the address: '' where that is another server's. */
export function keyFor(typed: string, connection: Connection | null): string {
	const origin = originOf(typed);
	return (origin && connection && origin === originOf(connection.address) && connection.key) || '';
}

/** What each model on a server is asked, by the name that the server has for it. */
const allPrompts = (): Map<string, unknown> =>
	new Map(Object.entries({ ...(recallJson(PROMPTS) as object | null) }));

/** Earlier versions of the app kept the words alone. */
function asPrompt(kept: unknown): OwnPrompt | null | undefined {
	if (kept === null) return null;
	const { words, asRegions } = Object(typeof kept === 'string' ? { words: kept } : kept);
	if (typeof words !== 'string' && asRegions !== true) return undefined;
	return { ...(typeof words === 'string' && { words }), ...(asRegions === true && { asRegions }) };
}

export const remembered = {
	/**
	 * What a person wants a model on a server to be asked: null for one that was found to know no words but its own, and
	 * undefined where nothing is known.
	 */
	promptFor: (model: string): OwnPrompt | null | undefined => asPrompt(allPrompts().get(model)),
	keepPrompt(model: string, prompt: OwnPrompt | null | undefined): void {
		const all = allPrompts();
		if (prompt === undefined) all.delete(model);
		else all.set(model, prompt);
		keep(PROMPTS, all.size > 0 ? JSON.stringify(Object.fromEntries(all)) : undefined);
	},
	/** Null when nothing was chosen yet. */
	get engine(): EngineId | null {
		const id = recall(ENGINE) as EngineId | null;
		return id && (SERVERS.includes(id) || browserEngine(id)) ? id : null;
	},
	set engine(id: EngineId | null) {
		keep(ENGINE, id ?? undefined);
	},
	/**
	 * The person's key at Anthropic, while Claude reads. It goes with the visit, and Claude with it: on the next one no
	 * page is sent there before somebody says so again.
	 */
	get claudeKey(): string | null {
		return recall(CLAUDE_KEY, thisVisit);
	},
	set claudeKey(key: string | null) {
		keep(CLAUDE_KEY, key ?? undefined, thisVisit);
	},
	get connection(): Connection | null {
		const address = recall(ADDRESS) ?? DEFAULT_GPU_SERVER;
		if (!address) return null;
		const model = recall(MODEL) ?? undefined;
		const kept = recallJson(KEY, thisVisit) as KeptKey | null;
		const key = kept?.address === address ? kept?.key : undefined;
		return { address, name: model ? titleOf(model) : '', model, key };
	},
	set connection(connection: Connection | null) {
		keep(ADDRESS, connection?.address);
		keep(MODEL, connection?.model);
		const { address, key } = connection ?? {};
		keep(KEY, key && JSON.stringify({ address, key }), thisVisit);
	},
};
