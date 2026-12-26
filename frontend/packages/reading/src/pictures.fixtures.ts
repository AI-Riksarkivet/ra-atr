/** For tests: pictures that nobody has to be able to draw. */
import type { Size } from '@ra-atr/document';
import type { Pictures } from './pictures.ts';

/** Every picture is upright, and of this size; null for files that are none. */
export const picturesOf = (size: Size | null): Pictures => ({
	sizeOf: async () => size,
	smaller: async (picture, limit) => {
		const full = size!;
		const scale = Math.min(1, limit / Math.max(full.width, full.height));
		return {
			picture: new Blob([picture], { type: 'image/jpeg' }),
			size: { width: full.width * scale, height: full.height * scale },
			full,
		};
	},
	upright: async (picture) => picture,
});
