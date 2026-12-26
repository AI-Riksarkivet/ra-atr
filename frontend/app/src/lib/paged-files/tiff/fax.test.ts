/** What is damaged in a fax. Whole ones, as other programs write them, are in `pieces.test.ts`. */
import { expect, it } from 'vitest';
import { decodeFax, type Fax } from './fax.ts';

/** The codes of some runs, by their colour and length. */
const WHITE = { 0: '00110101', 2: '0111', 8: '10011' };
const BLACK = { 4: '011', 10: '0000100' };
/** A row that follows the one above it: right below its next change, or one to the left; or two runs. */
const [BELOW, LEFT, RUNS] = ['1', '010', '001'];
/** Of nothing. */
const LOST = '0'.repeat(24);

const bytes = (bits: string): Uint8Array =>
	Uint8Array.from(bits.match(/.{1,8}/g)!, (byte) => Number.parseInt(byte.padEnd(8, '0'), 2));
/** Rows of eight pixels. */
const seen = (bits: string, rows: Fax['rows'], height: number): string[] =>
	decodeFax(bytes(bits), 8, height, { rows }).join('').match(/.{8}/g)!;

it('leaves the rest white after what is no code', () => {
	const white = '00000000';
	expect(seen(WHITE[2] + BLACK[4] + LOST, 'runs', 2)).toEqual([white, white]);
	const black = RUNS + WHITE[0] + BLACK[4] + BELOW;
	expect(seen(black + BELOW + LOST, 'differences', 3)).toEqual(['11110000', white, white]);
	expect(seen(black + RUNS + LOST, 'differences', 3)).toEqual(['11110000', white, white]);
});

it('keeps a run that is too long within its row', () => {
	const long = (WHITE[0] + BLACK[10]).padEnd(16, '0');
	expect(seen(long + WHITE[8], 'runs', 2)).toEqual(['11111111', '00000000']);
	const early = LEFT + BELOW + BELOW;
	expect(seen(RUNS + WHITE[0] + BLACK[4] + BELOW + early, 'differences', 2)).toEqual([
		'11110000',
		'11110000',
	]);
});
