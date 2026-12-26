/**
 * The decoder graph that also says where on the page it looked and which of its scores are the highest
 * (tools/reader-decoder/add_outputs.py), served by this site: the published graph with two outputs more, over the
 * published weights.
 */

/**
 * The graph made from exactly the published graph `published`, or undefined when there is none or it cannot be had.
 * `graphs.json` in the folder names the graphs by the SHA-256 of the one they were made from, so that a graph never
 * meets another revision's weights.
 */
export async function decoderGraph(
	address: (url: string) => string,
	base: string,
	published: Uint8Array<ArrayBuffer>,
): Promise<Uint8Array | undefined> {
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
		return name ? new Uint8Array(await (await get(name)).arrayBuffer()) : undefined;
	} catch {
		return undefined;
	}
}
