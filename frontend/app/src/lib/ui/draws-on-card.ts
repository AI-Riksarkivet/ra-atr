import { graphics } from '#lib/webgpu.ts';

let isThere = false;
let asked: Promise<void> | undefined;

/**
 * Whether the browser draws the page on a graphics card. Where it does not, each new frame is work for the processor, and
 * what fills the window moves less, or not at all. A browser that does not say is taken to have none. WebGL would tell it
 * in more of them, but starting it takes a fifth of a second where there is no card.
 */
export const drawsOnCard = (): boolean => isThere;

/** Ask, once. */
export const findCard = (): Promise<void> =>
	(asked ??= graphics().then((found) => {
		isThere = typeof found !== 'string';
	}));
