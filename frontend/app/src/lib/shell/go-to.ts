/** As a person types it: in any case, and with its letters whole, as the computer may have them in pieces. */
const plain = (text: string): string => text.normalize('NFC').toLocaleLowerCase();

/** Whether each word of what was typed stands in one of `names`. */
export function fits(typed: string, ...names: readonly string[]): boolean {
	const named = plain(names.join('\n'));
	return plain(typed)
		.split(/\s+/)
		.every((word) => named.includes(word));
}
