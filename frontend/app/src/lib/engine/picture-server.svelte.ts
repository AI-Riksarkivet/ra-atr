/** A server of the person's own that says how like pictures are, where they have connected one: else this computer does. */
import { EndpointError, meaningModelAt, type EndpointProblem } from '@ra-atr/reading';
import { keep, recall, recallJson, thisVisit } from '#lib/kept.ts';

export interface PictureServer {
	address: string;
	/** The name that it has for the model. */
	model: string;
	/** Its key: kept for this visit only. */
	key?: string | undefined;
}

const SERVER = 'ra-atr-picture-server';
const KEY = 'ra-atr-picture-server-key';

function remembered(): PictureServer | null {
	const { address, model } = Object(recallJson(SERVER));
	if (typeof address !== 'string' || typeof model !== 'string') return null;
	return { address, model, key: recall(KEY, thisVisit) ?? undefined };
}

class PictureServerState {
	#server = $state.raw(remembered());
	/** What was wrong with it the last time that it was asked. */
	trouble = $state.raw<EndpointProblem | null>(null);

	get server(): PictureServer | null {
		return this.#server;
	}

	/** Answers what is in the way; null when it is connected. */
	async connect(address: string, key?: string): Promise<EndpointProblem | null> {
		try {
			this.#take({ address, key, model: await meaningModelAt(address, key) });
			return null;
		} catch (error) {
			if (error instanceof EndpointError) return error.problem;
			throw error;
		}
	}

	disconnect(): void {
		this.#take(null);
	}

	#take(server: PictureServer | null): void {
		const { address, model, key } = server ?? {};
		keep(SERVER, server ? JSON.stringify({ address, model }) : undefined);
		keep(KEY, key, thisVisit);
		this.#server = server;
		this.trouble = null;
	}
}

export const pictureServer = new PictureServerState();
