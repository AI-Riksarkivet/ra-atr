/**
 * The pure parts of draft-and-verify decoding with the reader's DFlash2 draft (13 Dec), as
 * `runs/htr/onnx/spec_decode.py` does them (lossless against the one-token loop on 65 test pages in float32 there):
 *
 * - `walk`: the draft's candidate walk at temperature 0 (vLLM's `_selector_walk_kernel`): row 0 from index 0, then
 *   in each row the first largest score of the row of the index picked before.
 * - `Chooser`: the published rule's choice row by row: the history of row i holds the prompt, the tokens kept so far
 *   and the drafts d_0..d_{i-1} (all equal to kept tokens when row i is reached), so the repetition penalty and the
 *   no-repeat n-gram ban see exactly what the one-token loop would see at that step.
 * - `accept`: one verify call's rows against the proposal: each row's choice is kept; the call stops at the first
 *   choice that is not the next draft, after row K, or when the page ends. Returns the tokens kept.
 *
 * No runtime here, so that `bun test` can run it (test/draft.test.ts).
 */
import { logSumExp, MOST_CELLS } from '@ra-atr/reading';
import type { Highest, Row } from './highest';
import { LEAST, type Choice as RunnerUp } from './others';
import { RepetitionStop, type Marks } from './repetition-stop';
import { EOS, applyRule, argmax, penalised, type Rule } from './runner';

/**
 * ra-atr: on so many tokens in a row the model gave its own choices less than this on average (a log-probability): it
 * writes with nothing to go by. No written page that was measured went that low; on an empty one it wrote until the
 * limit.
 */
const UNSURE = { tokens: 256, logProb: -1 };

/** The draft's mask token (dflash_config.mask_token_id). */
export const MASK_TOKEN = 3;
/** Candidates a draft position keeps (dflash_config.selector_top_k). */
export const TOP_K = 16;
/** Tokens a draft proposes a call by default (vLLM was served with 16; the checkpoint allows up to 32). */
export const DEFAULT_K = 16;
export const MAX_K = 32;
/** ra-atr: tokens of the corner that a block begins with, `<x_...><y_...>`. */
const CORNER = 2;

/**
 * The walk over the draft's candidates: `candidates` [k, 16] ids, `scores` [k, 16, 16] (row p of position l: the
 * scores of l's candidates after l-1's candidate p).
 */
export function walk(candidates: ArrayLike<number | bigint>, scores: ArrayLike<number>, k: number): number[] {
	const tokens: number[] = [];
	let previous = 0;
	for (let step = 0; step < k; step++) {
		const base = (step * TOP_K + previous) * TOP_K;
		let best = 0;
		let bestValue = scores[base]!;
		for (let c = 1; c < TOP_K; c++) {
			const v = scores[base + c]!;
			if (v > bestValue) {
				bestValue = v;
				best = c;
			}
		}
		tokens.push(Number(candidates[step * TOP_K + best]!));
		previous = best;
	}
	return tokens;
}

/** ra-atr: what the rule says of the next token before any of its scores is looked at. */
interface Terms {
	/** It is this one. */
	given?: number;
	/** It is none of these. */
	banned?: ReadonlySet<number> | undefined;
	/** It is one of these. */
	among?: readonly number[] | undefined;
}

/** ra-atr: a token, and the logarithm of the probability that the model gave it. */
interface Choice {
	token: number;
	logProb: number;
}

/** The rule's history: prompt + generated, the set of ids seen, the n-grams' followers. */
export class Chooser {
	readonly ids: number[] = [];
	readonly seen = new Set<number>();
	readonly followers = new Map<string, Set<number>>();
	readonly promptLength: number;
	/**
	 * ra-atr: for each token kept after the prompt, the logarithm of the probability the model gave it, from its own
	 * scores before the rule. vLLM's `logprobs` are the same (`logprobs_mode` raw_logprobs, its default).
	 */
	readonly logProbs: number[] = [];
	/** ra-atr: by place among those, what a token could have been, where the model was not sure of it. */
	readonly runnersUp = new Map<number, readonly RunnerUp[]>();
	#logProb = 0;
	#generated = 0;
	readonly #stop: RepetitionStop | undefined;
	/** ra-atr: how far a table has come in the block that is being written. */
	#table: 'none' | 'begun' | 'rows' = 'none';
	/** ra-atr: a table has begun in it, whatever its columns are. */
	#isTable = false;
	/** ra-atr: how many cells the row that is being written has so far. */
	#cells = 0;
	/** ra-atr: how many tables had to be closed in a row that went on and on. */
	#closed = 0;
	/** ra-atr: of the last `UNSURE.tokens` tokens together. */
	#lately = 0;
	/** ra-atr: the model has lost its place, and the answer is ended before its end. */
	isLost = false;

	/**
	 * `ignoreEos`: the end token does not end the page (the warm-up, so that a draft and a verify call run).
	 * `marks`: ra-atr: needed for a rule with a repetition stop, or with a size of its own for tables.
	 * `asTable`: ra-atr: the first block is made to begin as a table, as `logitsprocs/table_insert.py` of the model's
	 * repository does it: where it begins and all that follows is the model's.
	 */
	constructor(
		promptIds: readonly number[],
		readonly rule: Rule,
		readonly maxNewTokens: number,
		readonly ignoreEos = false,
		readonly marks?: Marks,
		readonly asTable = false,
	) {
		if (rule.repetitionStop && marks) this.#stop = new RepetitionStop(rule.repetitionStop, marks);
		for (const id of promptIds) this.#push(id);
		this.promptLength = promptIds.length;
	}

	get generated(): number {
		return this.#generated;
	}

	#push(id: number): void {
		this.ids.push(id);
		this.seen.add(id);
		this.#follow(id);
		const { noRepeatNgram, tableNgram = noRepeatNgram } = this.rule;
		for (const size of new Set([noRepeatNgram, tableNgram])) {
			if (!size || this.ids.length < size) continue;
			const key = this.ids.slice(this.ids.length - size, this.ids.length - 1).join(',');
			let set = this.followers.get(key);
			if (!set) this.followers.set(key, (set = new Set()));
			set.add(id);
		}
	}

	/** ra-atr: the rows of a table are open from the end of its first cell to the end of its block. */
	#follow(id: number): void {
		if (!this.marks) return;
		const { classes, cells, rows, table } = this.marks;
		const start = this.ids.length - table.length;
		const isBegun = table.every((token, i) => token === this.ids[start + i]);
		if (classes.has(id)) this.#table = 'none';
		else if (isBegun) this.#table = 'begun';
		else if (this.#table === 'begun' && cells.has(id)) this.#table = 'rows';
		this.#isTable = !classes.has(id) && (isBegun || this.#isTable);
		this.#cells = this.#isTable && !rows.has(id) ? this.#cells + (cells.get(id) ?? 0) : 0;
	}

	/** The choice for the next token from its row of scores (all of them: changed in place by the rule). */
	async choose(row: Row): Promise<number> {
		// ra-atr: from the highest alone where they settle it.
		const terms = this.#terms();
		const { highest, all } = row instanceof Float32Array ? { highest: undefined, all: () => row } : row;
		const { token, logProb } =
			(highest && !terms.among && this.#fromHighest(highest, terms)) || this.#fromAll(await all(), terms);
		this.#logProb = logProb;
		// ra-atr: with what it could have been, where there is room for another likely one (others.ts).
		if (highest && logProb < Math.log1p(-Math.exp(LEAST)))
			this.runnersUp.set(
				this.#generated,
				Array.from(highest.tokens, (token, i) => ({ token, logProb: highest.scores[i]! - highest.sum })).filter(
					(other) => other.logProb > LEAST && other.token !== token && !terms.banned?.has(other.token),
				),
			);
		return token;
	}

	/** To be asked once before each token. */
	#terms(): Terms {
		if (this.rule.forcedEos && this.#generated === this.maxNewTokens - 1) return { given: EOS };
		const given = this.asTable ? this.marks?.table[this.#generated - CORNER] : undefined;
		if (given !== undefined) return { given };
		const { noRepeatNgram, tableNgram = noRepeatNgram } = this.rule;
		// A table names how many columns it has before its rows. Where the rule has to end that, the model cannot count them,
		// and would write rows without an end.
		if (this.#table === 'begun' && this.#banned(noRepeatNgram)) this.#table = 'none';
		// In a row that goes on and on the model has lost its place, and up to the most that it may write it does not find it
		// again. What follows on the page may be another matter; the rest of the same table is not.
		const isEndless = this.#cells >= MOST_CELLS;
		if (isEndless) {
			this.#cells = 0;
			this.isLost = this.asTable || this.#closed++ > 0;
			if (this.isLost) return { given: EOS };
		}
		if (this.#lately < UNSURE.tokens * UNSURE.logProb && this.#generated >= UNSURE.tokens) {
			this.isLost = true;
			return { given: EOS };
		}
		return {
			banned: this.#banned(this.#table === 'rows' ? tableNgram : noRepeatNgram),
			among: this.#stop?.due(this.ids) || isEndless ? this.#stop?.marks.corners : undefined,
		};
	}

	/** The tokens that would end an n-gram of this size that was written before. */
	#banned(size: number): ReadonlySet<number> | undefined {
		const start = this.ids.length + 1 - size;
		return size && start >= 0 ? this.followers.get(this.ids.slice(start).join(',')) : undefined;
	}

	#fromAll(logits: Float32Array, { given, banned, among }: Terms): Choice {
		const sum = logSumExp(logits);
		// The rule never raises a score, so the chosen token's is the model's own, unless a penalty lowers it.
		const scores = this.rule.repetitionPenalty === 1 ? logits : logits.slice();
		applyRule(scores, this.seen, banned, this.rule);
		const token =
			given ?? among?.reduce((best, id) => (scores[id]! > scores[best]! ? id : best)) ?? argmax(scores);
		return { token, logProb: logits[token]! - sum };
	}

	/** undefined: a token that is not among them could be the choice, or is it. */
	#fromHighest({ tokens, scores, least, sum }: Highest, { given, banned }: Terms): Choice | undefined {
		let choice: Choice | undefined;
		// The rule never raises a score, so one above the least of these is above those of all that are not here.
		let best = least;
		for (const [i, token] of tokens.entries()) {
			if (banned?.has(token)) continue;
			const score = this.seen.has(token) ? penalised(scores[i]!, this.rule) : scores[i]!;
			const isBest = given === undefined ? score > best || (score === best && token < (choice?.token ?? 0)) : token === given;
			if (!isBest) continue;
			best = score;
			choice = { token, logProb: scores[i]! - sum };
		}
		return choice;
	}

	/** Keep a token; true when the page is finished (the end token, or the limit). */
	keep(token: number): boolean {
		this.#push(token);
		this.logProbs.push(this.#logProb);
		this.#lately += this.#logProb - (this.logProbs.at(-1 - UNSURE.tokens) ?? 0);
		this.#logProb = 0;
		this.#generated++;
		return (token === EOS && !this.ignoreEos) || this.#generated >= this.maxNewTokens;
	}
}

/**
 * One verify call's rows: `rows(i)` gives row i's scores (k + 1 rows: after the anchor, after d_0, ...). Each row's
 * choice is kept (onKept is awaited after each, and may stop the page); the call stops at the first choice that is
 * not proposal[i], after row k, or when the page is finished. Returns the tokens kept and whether the page is done.
 */
export async function accept(
	chooser: Chooser,
	proposal: readonly number[],
	rows: (i: number) => Row,
	onKept?: (token: number) => boolean | void | Promise<boolean | void>,
): Promise<{ kept: number[]; done: boolean }> {
	const kept: number[] = [];
	for (let i = 0; i <= proposal.length; i++) {
		const choice = await chooser.choose(rows(i));
		kept.push(choice);
		let done = chooser.keep(choice);
		if (onKept && (await onKept(choice)) === true) done = true;
		if (done) return { kept, done: true };
		if (i === proposal.length || choice !== proposal[i]) break;
	}
	return { kept, done: false };
}

/** The draft's statistics for one page, for Timings. */
export interface DraftStats {
	k: number;
	/** Reader (verify) calls, the one that ends the page included, but not its pieces before that. */
	targetCalls: number;
	draftCalls: number;
	/** Tokens kept by each verify call after the first. */
	keptPerCall: number[];
	/** Seconds inside session.run of the verify calls after the first, and of the draft calls. */
	verifySeconds: number;
	draftSeconds: number;
	/** How the reader's cache was kept: see Runner's cacheMode. */
	cacheMode: string;
	/** The tied table was fed from one GPU buffer (else a CPU tensor, uploaded each call). */
	tableOnGpu: boolean;
	/**
	 * Seconds of the rounds after the first outside session.run, by part (14 Dec, for Timings): the draft call's
	 * and the verify call's own JavaScript around their runs, the rule and argmax of the rows (`choose`), and the
	 * page's token callback (`onToken`: posting the text, the turn of the event loop for Stop; the worker adds its
	 * parts, `onTokenYield` the turns and `onTokenPost` the text and its post).
	 */
	outside?:
		| {
				propose: number;
				verify: number;
				choose: number;
				onToken: number;
				onTokenYield?: number;
				onTokenPost?: number;
		  }
		| undefined;
}

export const meanKept = (s: DraftStats) =>
	s.keptPerCall.length ? s.keptPerCall.reduce((a, b) => a + b, 0) / s.keptPerCall.length : 0;
