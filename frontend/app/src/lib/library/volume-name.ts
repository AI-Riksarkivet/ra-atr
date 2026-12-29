/** What a volume that is made of files is called until a person gives it a name. */
import { plainName } from '@ra-atr/document';

/** `Släkten 07` in two parts: what stands before the number, and the number as it is written. */
const NUMBERED = /^(.*?)(\d+)$/;

/** From the names of its files, in their order: `brev.jpg`, `Släkten 01–12`, or `brev.jpg + 3`. */
export function volumeName(files: readonly string[]): string {
	const [first, ...others] = files;
	if (others.length === 0) return first;
	return numbered(files.map(plainName)) ?? `${first} + ${others.length}`;
}

/** From which number to which, where all have the same words before it and none is left out. */
function numbered(names: readonly string[]): string | null {
	const parts = names.map((name) => NUMBERED.exec(name));
	const [, words, from] = parts[0] ?? [];
	const isNext = (part: RegExpExecArray | null, i: number) =>
		part?.[1] === words && Number(part?.[2]) === Number(from) + i;
	if (from === undefined || !Number.isSafeInteger(Number(from) + names.length)) return null;
	return parts.every(isNext) ? `${words}${from}–${parts.at(-1)![2]}` : null;
}
