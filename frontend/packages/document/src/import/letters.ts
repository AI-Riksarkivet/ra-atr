/** The letters of a file: in the encoding that it names itself, else in the one that fits. */
export function textIn(bytes: Uint8Array): string {
	const [one, two] = bytes;
	const marked =
		one === 0xff && two === 0xfe ? 'utf-16le' : one === 0xfe && two === 0xff ? 'utf-16be' : null;
	const start = new TextDecoder('latin1').decode(bytes.subarray(0, 200));
	const named = /^\s*<\?xml[^>]*?encoding\s*=\s*["']([\w.:-]+)/.exec(start)?.[1];
	for (const label of [marked, named, 'utf-8']) {
		try {
			if (label) return new TextDecoder(label, { fatal: true }).decode(bytes);
		} catch {
			// It is in another one, or this one has no such name.
		}
	}
	// What older programs in western Europe wrote, which has a letter for every byte.
	return new TextDecoder('windows-1252').decode(bytes);
}
