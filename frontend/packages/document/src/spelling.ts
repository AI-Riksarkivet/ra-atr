/**
 * Old records spell a word in many ways: "qwarn", "qvarn", "quarn". Here each of them is brought down to what it has in
 * common with today's "kvarn", so that a search for one finds them all. What comes out is for comparing only: no more
 * Swedish than any of them. On 757 lines from 1654 to 1899, as the Swedish Lion 2026 read them, a search finds 80 % of a
 * word's places that way, against 69 % letter for letter, and 94 % of what comes with it is right.
 */

type Rule = readonly [what: RegExp, by: string];

/** For words in small letters, in this order: what one leaves is what the next one finds. */
const RULES: readonly Rule[] = [
	[/ſ/g, 's'],
	[/ß/g, 'ss'],
	[/[üÿ]/g, 'y'],
	[/[éèêëæ]/g, 'e'],
	[/[àáâ]/g, 'a'],
	[/ø/g, 'ö'],
	// schola, tack, och, Christopher
	[/sch/g, 'sk'],
	[/ck/g, 'kk'],
	[/ch/g, 'k'],
	[/ph/g, 'f'],
	// then, thet, thå; medh, migh, rådh, thill
	[/^th(?=[eäå])/g, 'd'],
	[/(?<=[dgkrt])h/g, ''],
	// vthi, vnder
	[/^v(?=[bdfgklmnpqst])/g, 'u'],
	// åhr, mehr, wahl
	[/(?<=[aeiouyåäö])h(?![aeiouyåäö])/g, ''],
	// wara, hvad, hwar, öfver, hafwa; af, lif; hafua
	[/[fh]?[vw]/g, 'v'],
	[/(?<=.)f/g, 'v'],
	[/vu(?=[aeiouyåäö])/g, 'v'],
	// qvarn, quinna
	[/q(?:v|u(?=[aeiouyåäö]))?/g, 'kv'],
	[/x/g, 'ks'],
	// Gudz, Frantz, but "zon" is no "son"; cedel, carl
	[/(?<=.)t?z/g, 's'],
	[/c(?=[eiyäö])/g, 's'],
	[/c/g, 'k'],
	// godt
	[/dt/g, 'tt'],
	// leijon, eij, may; tijd, frij; iag, iord; sielf, siuk, giort
	[/(?<=[aeouåäö])(?:ij|ji|j|y|i(?=[aeouåäö]|$))/g, 'j'],
	[/ij|ji/g, 'i'],
	[/^i(?=[aeouåäö])/g, 'j'],
	[/(?<=[bdfghklmnpqrstv])i(?=[eäöuå]|or)/g, 'j'],
	// giöra, kiöpa; kyrckia
	[/(?<=[gk])j(?=[eäöy])/g, ''],
	[/(?<=[gk])i(?=a)/g, ''],
	// nampn, sampt
	[/mp(?=[nst])/g, 'm'],
	// jemte, wägnar
	[/ä/g, 'e'],
	// siö, vthåå
	[/(?<=([aeiouyåö]))\1/g, ''],
];
/** effter, skepp, nilßon: but of a short word a double consonant makes another, as "hål" and "håll" or "tak" and "tack". */
const DOUBLE: Rule = [/(?<=([^aeiouyåö]))\1/g, ''];
const SHORT = 3;

/** A word for comparing, and where in the word as it is written each of its letters begins. */
interface Spelled {
	text: string;
	at: readonly number[];
}

function rewritten({ text, at }: Spelled, [what, by]: Rule): Spelled {
	const now = { text: '', at: [] as number[] };
	let done = 0;
	for (const { 0: found, index } of text.matchAll(what)) {
		now.text += text.slice(done, index) + by;
		now.at.push(...at.slice(done, index));
		for (let i = 0; i < by.length; i++) now.at.push(at[index + Math.min(i, found.length - 1)]!);
		done = index + found.length;
	}
	if (done === 0) return { text, at };
	return { text: now.text + text.slice(done), at: [...now.at, ...at.slice(done)] };
}

function spelledWord(word: string): Spelled {
	const plain = RULES.reduce(rewritten, { text: word, at: Array.from(word, (_, i) => i) });
	const single = rewritten(plain, DOUBLE);
	return single.text.length > SHORT ? single : plain;
}

/** A volume has the same words again and again. */
const known = new Map<string, Spelled>();
const MOST_KNOWN = 50_000;

function plainOf(word: string): Spelled {
	let plain = known.get(word);
	if (!plain) {
		if (known.size >= MOST_KNOWN) known.clear();
		known.set(word, (plain = spelledWord(word)));
	}
	return plain;
}

export const WORD = /\p{L}+/gu;

/** A text in small letters with its words brought down to that, and what stands between them as it is. */
export const spelled = (text: string): string => text.replace(WORD, (word) => plainOf(word).text);

/** Where in the text each letter of that begins, and where the text ends. */
export function lettersOf(text: string): number[] {
	const at: number[] = [];
	let done = 0;
	const keep = (to: number): void => {
		for (; done < to; done++) at.push(done);
	};
	for (const { 0: word, index } of text.matchAll(WORD)) {
		keep(index);
		for (const place of plainOf(word).at) at.push(index + place);
		done = index + word.length;
	}
	keep(text.length + 1);
	return at;
}

/**
 * Where a stretch [from, to) of a spelled text stands in the text as it is written, by its `lettersOf`. Letters that were
 * left out go with the one before them.
 */
export function writtenAt(letters: readonly number[], from: number, to: number): [number, number] {
	// Two letters can stand for one, as "ks" for "x".
	while (letters[to] === letters[to - 1]) to++;
	return [letters[from]!, letters[to]!];
}
