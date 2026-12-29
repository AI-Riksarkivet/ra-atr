/** Everybody and everything that is tagged in a volume, by name, and where each of them stands: the index of a book. */
import { taggedIn, type Range } from '@ra-atr/document';
import type { ImageDocument } from '#lib/types.ts';

export interface Mention {
	page: ImageDocument;
	/** The block and the line that it stands in, and the words of the line that it is. */
	group: string;
	line: number;
	words: Range;
	/** The line's place on its page, from 1. */
	number: number;
}

export interface Entry {
	kind: string;
	/** As it is written where it stands first. */
	name: string;
	mentions: Mention[];
}

/** The entries by their names. What is written with other capitals is the same; what is spelled otherwise is not. */
export function tagIndex(pages: readonly ImageDocument[], locale: string): Entry[] {
	const entries = new Map<string, Entry>();
	for (const page of pages) {
		if (!page.lines.some(({ tags }) => tags?.length)) continue;
		const lines = new Map(page.lines.map((line) => [line.id, line]));
		let number = 0;
		for (const { id: group, lineIds } of page.groups)
			for (const id of lineIds) {
				const line = lines.get(id);
				if (!line) continue;
				number++;
				for (const { kind, text, tag } of taggedIn(line)) {
					const name = text.replace(/\s+/g, ' ');
					const key = `${kind}\n${name.normalize('NFC').toLocaleLowerCase(locale)}`;
					const entry = entries.get(key) ?? { kind, name, mentions: [] };
					entry.mentions.push({ page, group, line: id, words: [tag.from, tag.to], number });
					entries.set(key, entry);
				}
			}
	}
	const { compare } = new Intl.Collator(locale, { numeric: true });
	return [...entries.values()].sort((a, b) => compare(a.name, b.name));
}
