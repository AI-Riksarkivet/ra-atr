/**
 * The windows of the app that this browser has open. They share one shelf, and each has its volumes in memory: what one
 * has kept, the others hear of, and take from there. A window that knew nothing of it would write over it with what it
 * has itself.
 */

/** What a window has kept or removed. */
export type News =
	| { scans: readonly { volumeId: string; number: number }[] }
	| { volume: string }
	| { removed: string };

const NAME = 'ra-atr-shelf';

/** Hear what the other windows tell. Returns the way to tell them something; a browser without one tells nothing. */
export function otherWindows(onnews: (news: News) => void): (news: News) => void {
	if (!('BroadcastChannel' in globalThis)) return () => {};
	const channel = new BroadcastChannel(NAME);
	channel.onmessage = ({ data }: MessageEvent<News>) => onnews(data);
	return (news) => channel.postMessage(news);
}
