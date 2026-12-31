/**
 * What becomes of a line when a word in it is replaced together with others in the whole volume. It is a correction like
 * one that a person writes, but they have seen that word and not read the line: what is known of the others stays.
 */
import {
	carryTags,
	cutTags,
	isSeen,
	joinTags,
	wordRanges,
	wordsAt,
	wordsTouched,
	type Range,
	type Tag,
} from '@ra-atr/document';
import { carry, sureOfLine } from '@ra-atr/reading';
import type { Line } from '#lib/types.ts';
import { readFor, readIn } from './changed-lines.ts';
import { isLeft, isRow, seenTo } from './table-rows.ts';

/** A stretch of a line's text, and what is to stand there. */
export interface Change {
	readonly range: Range;
	readonly by: string;
	/** It is the second half of a word that goes over the end of a line: the two are one place. */
	readonly isRest?: boolean;
}

/** How many places these are. */
export const placesIn = (changes: readonly Change[]): number =>
	changes.filter(({ isRest }) => !isRest).length;

/** With one of them: the words that it touches are others, and what is known of the rest goes along with that. */
function withOne(
	line: Pick<Line, 'text' | 'words' | 'tags'>,
	{ range: [from, to], by }: Change,
): Pick<Line, 'text' | 'words' | 'tags'> {
	const { text, words, tags } = line;
	const now = text.slice(0, from) + by + text.slice(to);
	const [first, end] = wordsTouched(text, [from, to]) ?? [0, 0];
	const all = wordsAt(text);
	// As many words as before stand behind it, whatever there are in it now.
	const behind = all.length - end;
	const nowAt = wordsAt(now);
	const nowEnd = nowAt.length - behind;
	const [was, is] = [
		text.slice(all[first]?.[0], all[end - 1]?.[1]),
		now.slice(nowAt[first]?.[0], nowAt[nowEnd - 1]?.[1]),
	];
	const known = words && wordRanges(line).length > 0;
	return {
		text: now,
		...(words && {
			words: known
				? [
						...words.slice(0, first),
						...seenTo(carry(is, words.slice(first, end))),
						...words.slice(end),
					]
				: seenTo(carry(now, words)),
		}),
		tags: tagsOver(tags, [first, end], nowEnd - first, was, is),
	};
}

/** The tags, where `count` words stand in place of these. One that lies over the end of them lies over all of the new ones. */
function tagsOver(
	tags: Line['tags'],
	[first, end]: Range,
	count: number,
	was: string,
	is: string,
): Line['tags'] {
	const by = first + count - end;
	const now = (tags ?? []).flatMap((tag): Tag | [] => {
		if (tag.to <= first) return tag;
		if (tag.from >= end) return { ...tag, from: tag.from + by, to: tag.to + by };
		// All of it, or word for word: then nothing has to be guessed.
		if (tag.from <= first && tag.to >= end) return { ...tag, to: tag.to + by };
		if (by === 0) return tag;
		const [inside] = carryTags(cutTags([tag], [first, end]), was, is) ?? [];
		if (tag.from < first) return { ...tag, to: first + (inside?.to ?? 0) };
		if (tag.to > end) return { ...tag, from: first + (inside?.from ?? count), to: tag.to + by };
		return inside ? { ...tag, from: first + inside.from, to: first + inside.to } : [];
	});
	return joinTags([{ text: '', tags: now }]);
}

/** What changes in the line with these, which are of its text as it is; null where that says the same again. */
/** `isListed`: by the person's list, and nobody has seen it. */
export function replacedIn(
	line: Line,
	changes: readonly Change[],
	isListed = false,
): Partial<Line> | null {
	// From its end on: the others keep their places.
	const { text, words, tags } = changes
		.toSorted((a, b) => b.range[0] - a.range[0])
		.reduce<Pick<Line, 'text' | 'words' | 'tags'>>(withOne, line);
	if (text === line.text) return null;
	const { read, edited } = readFor(readIn(line), text);
	const isOfModel = !!words?.some(isLeft);
	return {
		text,
		...(words && { words }),
		tags,
		read,
		edited,
		// A table's row tells by its words whether something of it is in doubt.
		partly: isListed ? edited && 'listed' : (edited && !isRow(text) && !isSeen(line)) || undefined,
		takenFrom: undefined,
		stale: true,
		...(isOfModel && { confidence: sureOfLine(words!.map(({ certainty = 1 }) => certainty)) }),
	};
}
