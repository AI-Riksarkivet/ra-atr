/**
 * The graphs that this site serves for a published model, over the published weights: the decoder that also says where
 * on the page it looked and which of its scores are the highest, and its drafter (tools/reader-decoder/add_outputs.py),
 * and the vision encoder in steps (tools/reader-encoder/cut.py).
 *
 * `graphs.json` in each folder names them by the SHA-256 of the published graph that they were made from, so that a
 * graph never meets another revision's weights.
 */
import type { EncoderGraphs, EncoderWeights } from './encoder';

/** A file of the folder at `base`; `address` completes its address. */
type Address = (url: string) => string;

const bytesOf = async (res: Response) => new Uint8Array(await res.arrayBuffer());

/** What `make` makes of the name that the folder has for the published graph; undefined where anything of it is missing. */
async function madeFrom<T>(
	address: Address,
	base: string,
	published: Uint8Array<ArrayBuffer>,
	make: (name: string, get: (name: string) => Promise<Response>) => Promise<T>,
): Promise<T | undefined> {
	try {
		// Asked for anew each time: a web server may let the browser keep .onnx files unasked for days.
		const get = async (name: string) => {
			const res = await fetch(address(`${base}${name}`), { cache: 'no-cache' });
			if (!res.ok) throw new Error(`${name}: ${res.status}`);
			return res;
		};
		const graphs = (await (await get('graphs.json')).json()) as Record<string, string>;
		const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', published));
		const name = graphs[Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('')];
		return name ? await make(name, get) : undefined;
	} catch {
		return undefined;
	}
}

/**
 * The decoder, or the drafter, made from exactly the published graph `published`, or undefined when there is none or it
 * cannot be had.
 */
export const decoderGraph = (address: Address, base: string, published: Uint8Array<ArrayBuffer>) =>
	madeFrom(address, base, published, async (name, get) => bytesOf(await get(name)));

/** The same of the vision encoder's steps. */
export const encoderGraphs = (address: Address, base: string, published: Uint8Array<ArrayBuffer>) =>
	madeFrom(address, base, published, async (name, get): Promise<EncoderGraphs> => {
		const graph = async (step: string) => bytesOf(await get(`${name}/${step}.onnx`));
		const [weights, head, before, after, tail] = await Promise.all([
			get(`${name}/weights.json`).then((res) => res.json() as Promise<EncoderWeights>),
			graph('head'),
			graph('before'),
			graph('after'),
			graph('tail'),
		]);
		return { weights, head, before, after, tail };
	});
