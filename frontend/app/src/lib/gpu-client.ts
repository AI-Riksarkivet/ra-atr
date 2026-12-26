/** The client of this project's GPU server, which runs the line pipeline's models on a graphics card of its own. */
import { besides, EndpointError, reach, Silence } from '@ra-atr/reading';
import { upright } from './library/pictures.ts';
import type { Rect } from './types.ts';

const silenceOf = (address: string): Silence =>
	new Silence((signal) => reach(`${address}/health`, { signal, cache: 'no-store' }));

/** The server that reads now; '' for none. */
let base = '';
let silence = silenceOf(base);

/** Read on the server at this address from now on; '' for the models in this browser. */
export function useGpuServer(address: string): void {
	base = address.replace(/\/$/, '');
	silence = silenceOf(base);
	uploads = new WeakMap();
}

export const isGpuServerEnabled = (): boolean => base !== '';

/** The name of the graphics card of the server at this address ('' where it does not say); null when none is there. */
export async function findGpuServer(address: string): Promise<string | null> {
	const url = address.replace(/\/$/, '');
	const get = (path: string) =>
		fetch(`${url}${path}`, { signal: AbortSignal.timeout(5000), ...besides(url) });
	try {
		const health = await get('/health');
		if (!health.ok) return null;
		// Other servers answer here too, but only this project's says what card it has.
		const { gpu } = (await health.json()) as { gpu?: { name?: string } | null };
		if (!gpu || typeof gpu !== 'object') return null;
		// Its models may still be starting. A server run without them as services has no such list.
		const status = await get('/status').catch(() => null);
		if (status?.ok) {
			const { deployments = {} } = (await status.json()) as {
				deployments?: Record<string, { status: string }>;
			};
			if (Object.values(deployments).some((model) => model.status !== 'HEALTHY')) return null;
		}
		return gpu.name ?? '';
	} catch {
		return null;
	}
}

/** Where such a server is found on the computer that runs this app: behind the app's own address first. */
export const LOCAL_GPU_SERVERS = ['/gpu', 'http://localhost:8080', 'http://127.0.0.1:8080'];

async function post(path: string, body: FormData, signal?: AbortSignal): Promise<Response> {
	const followed = silence.follow(signal);
	try {
		const answer = await reach(`${base}${path}`, { method: 'POST', body, signal: followed.signal });
		followed.heard();
		// It is not about what was asked: the server is starting, or a proxy answers for one that is gone.
		if ([502, 503, 504].includes(answer.status))
			throw new EndpointError('busy', `GPU ${path} failed: ${answer.status}`);
		return answer;
	} finally {
		followed.end();
	}
}

/** The server's name for a picture that it has been sent. A page has another picture once it is cut or cropped. */
let uploads = new WeakMap<Blob, Promise<string>>();

async function upload(picture: Blob): Promise<string> {
	const form = new FormData();
	form.append('image', new File([await upright(picture)], 'page.jpg', { type: 'image/jpeg' }));
	const answer = await post('/upload-image', form);
	if (!answer.ok) throw new Error(`Upload failed: ${answer.status}`);
	const { image_id: id } = (await answer.json()) as { image_id: string };
	return id;
}

function uploaded(picture: Blob): Promise<string> {
	const known = uploads.get(picture);
	if (known) return known;
	const fresh = upload(picture);
	uploads.set(picture, fresh);
	// The next one who asks tries again.
	fresh.catch(() => uploads.delete(picture));
	return fresh;
}

/** Ask a model about a picture, or about a box on it. */
async function ask(
	path: string,
	picture: Blob,
	box: Rect | undefined,
	signal?: AbortSignal,
): Promise<unknown> {
	const send = async (name: Promise<string>): Promise<Response> => {
		const form = new FormData();
		form.append('image_id', await name);
		if (box) for (const side of ['x', 'y', 'w', 'h'] as const) form.append(side, `${box[side]}`);
		return post(path, form, signal);
	};
	const name = uploaded(picture);
	let answer = await send(name);
	if (answer.status === 500) {
		// It may have let go of the picture meanwhile. Many lines are asked for at once: one of them sends it anew.
		if (uploads.get(picture) === name) uploads.delete(picture);
		answer = await send(uploaded(picture));
	}
	if (!answer.ok) throw new Error(`GPU ${path} failed: ${answer.status}`);
	return answer.json();
}

export const gpuDetectLayout = (picture: Blob, signal?: AbortSignal) =>
	ask('/detect-layout', picture, undefined, signal) as Promise<{
		regions: (Rect & { label: string; confidence: number })[];
	}>;

/** From the top, as `worker-detect.ts` gives them: the server does not say that its lines are in any order. */
export async function gpuDetectLines(
	picture: Blob,
	region: Rect,
	signal?: AbortSignal,
): Promise<{ lines: (Rect & { confidence: number })[] }> {
	const { lines } = (await ask('/detect-lines', picture, region, signal)) as {
		lines: (Rect & { confidence: number })[];
	};
	return { lines: lines.toSorted((a, b) => a.y - b.y || a.x - b.x) };
}

export const gpuTranscribe = (picture: Blob, line: Rect, signal?: AbortSignal) =>
	ask('/transcribe', picture, line, signal) as Promise<{ text: string; confidence: number }>;
