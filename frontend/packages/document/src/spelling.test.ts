import { expect, it } from 'vitest';
import { lettersOf, spelled, writtenAt } from './spelling.ts';

/** As they stand in old records, and today's. */
const SAME: Record<string, string> = {
	advocat: 'advokat',
	af: 'av',
	afträdet: 'avträdet',
	befalningh: 'befallning',
	begiäran: 'begäran',
	beswär: 'besvär',
	biörck: 'björk',
	blef: 'blev',
	bref: 'brev',
	brukh: 'bruk',
	carl: 'karl',
	christopher: 'kristoffer',
	chronan: 'kronan',
	closter: 'kloster',
	cedel: 'sedel',
	dheth: 'det',
	dhetta: 'detta',
	echta: 'äkta',
	effter: 'efter',
	eij: 'ej',
	elliest: 'eljest',
	fahr: 'far',
	fempton: 'femton',
	fiärde: 'fjärde',
	frantz: 'frans',
	frij: 'fri',
	giordt: 'gjort',
	giäld: 'gäld',
	giöra: 'göra',
	godt: 'gott',
	greffwe: 'greve',
	gudz: 'guds',
	hafua: 'hava',
	hafwer: 'haver',
	hielp: 'hjälp',
	huus: 'hus',
	hvit: 'vit',
	hwariehanda: 'varjehanda',
	iagh: 'jag',
	johnßon: 'jonsson',
	jemte: 'jämte',
	kiöpa: 'köpa',
	kyrckian: 'kyrkian',
	kyrckia: 'kyrka',
	leijon: 'lejon',
	lijf: 'liv',
	lorentz: 'lorens',
	maij: 'maj',
	medh: 'med',
	mehra: 'mera',
	migh: 'mig',
	nampn: 'namn',
	ofvan: 'ovan',
	quinna: 'kvinna',
	qvarn: 'kvarn',
	qwarn: 'kvarn',
	rådh: 'råd',
	sampt: 'samt',
	schola: 'skola',
	ſielf: 'själv',
	siuk: 'sjuk',
	siö: 'sjö',
	skiep: 'skepp',
	thenne: 'denne',
	thill: 'till',
	thå: 'då',
	tienst: 'tjänst',
	tijd: 'tid',
	vthan: 'utan',
	vnder: 'under',
	wahl: 'val',
	wara: 'vara',
	wrede: 'vrede',
	wäxt: 'växt',
	åhr: 'år',
	öfwer: 'över',
};

it.each(Object.entries(SAME))('takes %s and %s for the same word', (old, now) => {
	expect(spelled(old)).toBe(spelled(now));
});

it.each([
	['hål', 'håll'],
	['tak', 'tack'],
	['bok', 'bock'],
	['och', 'ock'],
	['zon', 'son'],
	['men', 'min'],
	['christian', 'jan'],
	['reinhold', 'ej'],
])('does not take %s for %s, nor find the one in the other', (one, other) => {
	expect(spelled(one)).not.toContain(spelled(other));
});

it('leaves what stands between the words', () => {
	expect(spelled('d. 3 åhr, 12 öre.')).toBe('d. 3 år, 12 öre.');
	expect([spelled(''), lettersOf('')]).toEqual(['', [0]]);
});

it('knows of every letter where it was written', () => {
	const text = 'then 3 hwarföre axel johnßon';
	const plain = spelled(text);
	expect(plain).toBe('den 3 varvöre aksel jonson');
	const letters = lettersOf(text);
	// And of the end of the text.
	expect(letters).toHaveLength(plain.length + 1);
	const written = (word: string): string => {
		const from = plain.indexOf(word);
		return text.slice(...writtenAt(letters, from, from + word.length));
	};
	const words = ['den', '3', 'var', 'vö', 'a', 'ak', 'sel', 'jo', 'son'];
	expect(words.map(written)).toEqual(['then', '3', 'hwar', 'fö', 'a', 'ax', 'xel', 'joh', 'ßon']);
});
