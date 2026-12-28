import { zipSync, type Zippable } from 'fflate';

/** The years that a ZIP can hold. */
const [FIRST, LAST] = [1980, 2099];

/** Files in a ZIP, by their names. A computer whose clock has stopped can save one, too: it stands on a day in 1970. */
export function zipped(files: Zippable, now: Date): Uint8Array<ArrayBuffer> {
	const year = now.getFullYear();
	const mtime = year < FIRST || year > LAST ? new Date(FIRST, 0, 1) : now;
	// The usual level, 6, takes twice as long for a file that is hardly smaller, and the window waits meanwhile.
	return zipSync(files, { mtime, level: 4 });
}
