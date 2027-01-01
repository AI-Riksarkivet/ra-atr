/** What a text of a page is called: by the file that it was loaded from, or by what has read it. */
import { titleOf, wordsFor, type OwnPrompt } from '@ra-atr/reading';
import { getLocale, t } from '#lib/i18n.svelte.ts';
import { isByHand } from '#lib/library/versions.ts';
import type { TextVersion } from '#lib/types.ts';

type Known = Pick<TextVersion, 'made' | 'models'>;
/** What was asked for a text, and of which models. */
export type AskedFor = Pick<TextVersion, 'models' | 'prompts'>;

export const textName = ({ made, models }: Known): string =>
	(made?.inArchive ? t('version.archive') : null) ??
	(made?.file && made.inPdf ? t('version.pdf', { name: made.file }) : made?.file) ??
	(models.map(titleOf).join(', ') ||
		t(isByHand({ made, models }) ? 'version.byHand' : 'version.unknown'));

/** So many letters of a prompt tell it from another one. */
const TELLING = 60;

const inOneLine = (words: string): string => words.trim().replace(/\s+/g, ' ');

/** How far a prompt is the same as another one; 0 for one that ends there: nothing in it tells the two apart. */
function sameUntil(words: string, other: string): number {
	let same = 0;
	while (same < words.length && words[same] === other[same]) same++;
	return same < words.length ? same : 0;
}

/**
 * A person's words in short. Most begin with the usual prompt and change something in it, so they are told from where
 * they are no longer the same; and where one of `others` goes on like them for longer than is to be seen, from where that
 * is no longer the same.
 */
function inShort(
	{ words = '', asRegions }: OwnPrompt,
	[model = '']: readonly string[],
	others: readonly string[] = [],
): string {
	/** Where the sentence begins that is another one from there on, or its word where the sentence is a long one. */
	const partsAt = (at: number): number => {
		const behindLast = (...ends: string[]): number =>
			Math.max(...ends.map((end) => words.slice(0, at).lastIndexOf(end))) + 1;
		const sentence = behindLast('.', '!', '?', '\n');
		return at - sentence > TELLING / 2 ? behindLast(' ', '\n') : sentence;
	};
	let from = partsAt(sameUntil(words, wordsFor({ name: model }, asRegions)?.words ?? ''));
	for (const until of others.map((other) => sameUntil(words, other)).toSorted((a, b) => a - b))
		if (until >= from + TELLING) from = partsAt(until);
	const cut = (said: string): string =>
		said.length > TELLING ? `${said.slice(0, TELLING).trimEnd()}…` : said;
	const own = inOneLine(words.slice(from));
	return from > 0 && own ? `… ${cut(own)}` : cut(inOneLine(words));
}

/**
 * What a person had the models asked for a text, in short; null where they were asked as usual. `among`: the texts that
 * it stands beside, from which it is told apart.
 */
export function promptInWords(
	{ models, prompts = [] }: AskedFor,
	among: readonly AskedFor[] = [],
): string | null {
	const others = among.flatMap(({ prompts = [] }) => prompts.flatMap(({ words }) => words ?? []));
	const said = prompts.map((prompt) => {
		if (prompt.words === undefined) return t('prompt.usual');
		if (!prompt.words.trim()) return t('prompt.picture');
		return t('prompt.quote', { words: inShort(prompt, models, others) });
	});
	// That the words were the usual ones is worth telling only beside others.
	const isUsual = prompts.length === 1 && prompts[0].words === undefined;
	const words = isUsual ? '' : [...new Set(said)].join(', ');
	const regions = prompts.some(({ asRegions }) => asRegions) ? t('prompt.regions') : '';
	return [words, regions].filter(Boolean).join(' · ') || null;
}

/** All that a person wrote for a text; '' where that is nothing. */
export const ownWords = ({ prompts = [] }: Pick<AskedFor, 'prompts'>): string =>
	prompts.flatMap(({ words }) => words?.trim() || []).join('\n\n');

/** The same, but null where `promptInWords` has all of it. */
export function promptInFull(text: AskedFor): string | null {
	const short = promptInWords(text) ?? '';
	const isAllThere =
		text.prompts?.every(({ words = '' }) => short.includes(inOneLine(words))) ?? true;
	return isAllThere ? null : ownWords(text);
}

/** When it was read, or loaded; '' where that is not known. */
export const textDate = ({ made }: Known): string =>
	made
		? new Date(made.at).toLocaleString(getLocale(), { dateStyle: 'medium', timeStyle: 'short' })
		: '';
