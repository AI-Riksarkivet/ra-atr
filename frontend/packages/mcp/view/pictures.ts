/**
 * Pictures in the app. By its rules a chat lets an app show the `data:` addresses that hold a picture themselves, and of
 * others only those that the server has named: so every picture becomes one. Some chats refuse even these to an `<img>`:
 * what works on a picture takes its pixels from the bytes.
 */
import { fromBase64, type Rect, type Size, type Turn } from '@ra-atr/document';
import { dataIn, type Picture } from './session.svelte.ts';

/** What a server takes at once is 4 MB, and a picture grows by a third on its way. */
const MOST_BYTES = 2.8 * 2 ** 20;
/** As large as the models look at a page, and then some. */
const LONGEST_SIDE = 3000;

async function addressOf(bytes: Blob): Promise<string> {
	const reader = new FileReader();
	return new Promise((resolve, reject) => {
		reader.onload = () => resolve(reader.result as string);
		reader.onerror = () => reject(reader.error);
		reader.readAsDataURL(bytes);
	});
}

/** What such an address holds. */
export const bytesIn = (address: string): Uint8Array<ArrayBuffer> =>
	fromBase64(dataIn(address).data);

/** The picture at an address that the server has named. */
export async function fetched(address: string, signal: AbortSignal): Promise<string> {
	const answer = await fetch(address, { signal });
	if (!answer.ok) throw new Error(`${answer.status} ${address}`);
	return addressOf(await answer.blob());
}

function draw(size: Size, paint: (context: CanvasRenderingContext2D) => void): HTMLCanvasElement {
	const canvas = document.createElement('canvas');
	Object.assign(canvas, size);
	const context = canvas.getContext('2d')!;
	context.imageSmoothingQuality = 'high';
	// A picture may have holes: they are paper.
	context.fillStyle = 'white';
	context.fillRect(0, 0, size.width, size.height);
	paint(context);
	return canvas;
}

/** Draws the whole picture on a small canvas. One that cannot be drawn leaves it as it is. */
export async function drawSmall(canvas: HTMLCanvasElement, address: string): Promise<void> {
	const { width, height } = canvas;
	const size = { resizeWidth: width, resizeHeight: height, resizeQuality: 'high' } as const;
	const bitmap = await createImageBitmap(new Blob([bytesIn(address)]), size).catch(() => null);
	if (!bitmap) return;
	canvas.getContext('2d')!.drawImage(bitmap, 0, 0, width, height);
	bitmap.close();
}

/** The file as it is sent: upright, and as large as goes. Null for one that this browser cannot read. */
export async function handedIn(file: File): Promise<Picture | null> {
	const bitmap = await createImageBitmap(file).catch(() => null);
	if (!bitmap) return null;
	let by = Math.min(1, LONGEST_SIDE / Math.max(bitmap.width, bitmap.height));
	for (;;) {
		const size = { width: Math.round(bitmap.width * by), height: Math.round(bitmap.height * by) };
		const canvas = draw(size, (context) =>
			context.drawImage(bitmap, 0, 0, size.width, size.height),
		);
		const address = canvas.toDataURL('image/jpeg', 0.9);
		if (address.length * 0.75 <= MOST_BYTES) {
			bitmap.close();
			return { name: file.name, address };
		}
		by *= 0.8;
	}
}

/** A part of a picture, turned the right way up, and with its longer side at most so long. */
export async function cut(
	{ address }: Pick<Picture, 'address'>,
	{ rect, turn }: { rect: Rect; turn: Turn },
	most = Number.POSITIVE_INFINITY,
): Promise<string> {
	const { x, y, w, h } = rect;
	const bitmap = await createImageBitmap(new Blob([bytesIn(address)]), x, y, w, h);
	const by = Math.min(1, most / Math.max(w, h));
	const [across, down] = [Math.round(w * by), Math.round(h * by)];
	const lies = turn === 90 || turn === 270;
	const size = lies ? { width: down, height: across } : { width: across, height: down };
	const canvas = draw(size, (context) => {
		context.translate(size.width / 2, size.height / 2);
		context.rotate((turn * Math.PI) / 180);
		context.drawImage(bitmap, -across / 2, -down / 2, across, down);
	});
	bitmap.close();
	return canvas.toDataURL('image/jpeg', 0.92);
}
