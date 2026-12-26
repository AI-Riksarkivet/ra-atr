import { fromBase64 } from '@ra-atr/document';

/**
 * A still picture as something to draw from: an `<img>`, or its pixels where the page may show no address that it makes
 * itself, as an app inside a chat.
 */
export type Still = HTMLImageElement | ImageBitmap;

export const stillSize = (still: Still): { width: number; height: number } =>
	'naturalWidth' in still
		? { width: still.naturalWidth, height: still.naturalHeight }
		: { width: still.width, height: still.height };

function elementOf(url: string): Promise<HTMLImageElement> {
	const img = new Image();
	return new Promise((resolve, reject) => {
		img.onload = () => resolve(img);
		img.onerror = reject;
		img.src = url;
	});
}

/** The picture that these bytes are; null where they are none that the browser reads. */
export async function stillOf(bytes: Blob): Promise<Still | null> {
	const url = URL.createObjectURL(bytes);
	try {
		return await elementOf(url).catch(() => createImageBitmap(bytes));
	} catch {
		return null;
	} finally {
		// A loaded `<img>` keeps its pixels when its address is released.
		URL.revokeObjectURL(url);
	}
}

/** The bytes that an address holds itself, as base64. They are not fetched: not every page may fetch such an address. */
export function bytesIn(url: string): Blob {
	const [, type = '', data = ''] = /^data:([^;,]*)[^,]*,(.*)$/s.exec(url) ?? [];
	return new Blob([fromBase64(data)], { type });
}
