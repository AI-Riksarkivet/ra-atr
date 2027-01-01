/** Has a person's own server look at pictures, in place of the model in this browser. */
import { EndpointError, rowFrom } from '@ra-atr/reading';
import { pictureServer, type PictureServer } from '#lib/engine/picture-server.svelte.ts';
import { note } from '#lib/log/note.ts';
import type { Looker } from './picture-look.svelte.ts';

export const servedLooker =
	({ address, key, model }: PictureServer): Looker<Int8Array<ArrayBuffer>> =>
	(answer) => {
		pictureServer.trouble = null;
		const ending = new AbortController();
		return {
			isReady: true,
			async ask({ id, picture }) {
				try {
					answer({
						id,
						said: await rowFrom({ url: address, key, model }, picture, ending.signal),
					});
				} catch (error) {
					if (ending.signal.aborted) return;
					pictureServer.trouble = error instanceof EndpointError ? error.problem : 'answer';
					note('warning', 'picture.like', 'A server could not look at a picture', { error });
					answer({ failed: true });
				}
			},
			end: () => ending.abort(),
		};
	};
