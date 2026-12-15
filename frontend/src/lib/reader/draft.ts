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
import { EOS, applyRule, argmax, type Rule } from './runner';

/** The draft's mask token (dflash_config.mask_token_id). */
export const MASK_TOKEN = 3;
/** Candidates a draft position keeps (dflash_config.selector_top_k). */
export const TOP_K = 16;
/** Tokens a draft proposes a call by default (vLLM was served with 16; the checkpoint allows up to 32). */
export const DEFAULT_K = 16;
export const MAX_K = 32;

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

/** The rule's history: prompt + generated, the set of ids seen, the n-grams' followers. */
export class Chooser {
	readonly ids: number[] = [];
	readonly seen = new Set<number>();
	readonly followers = new Map<string, Set<number>>();
	readonly promptLength: number;
	#generated = 0;

	/** `ignoreEos`: the end token does not end the page (the warm-up, so that a draft and a verify call run). */
	constructor(
		promptIds: readonly number[],
		readonly rule: Rule,
		readonly maxNewTokens: number,
		readonly ignoreEos = false,
	) {
		for (const id of promptIds) this.#push(id);
		this.promptLength = promptIds.length;
	}

	get generated(): number {
		return this.#generated;
	}

	#push(id: number): void {
		this.ids.push(id);
		this.seen.add(id);
		const size = this.rule.noRepeatNgram;
		if (!size || this.ids.length < size) return;
		const key = this.ids.slice(this.ids.length - size, this.ids.length - 1).join(',');
		let set = this.followers.get(key);
		if (!set) this.followers.set(key, (set = new Set()));
		set.add(id);
	}

	/** The choice for the next token from its logits (changed in place by the rule). */
	choose(logits: Float32Array): number {
		if (this.rule.forcedEos && this.#generated === this.maxNewTokens - 1) return EOS;
		return argmax(applyRule(logits, this.ids, this.seen, this.followers, this.rule));
	}

	/** Keep a token; true when the page is finished (the end token, or the limit). */
	keep(token: number): boolean {
		this.#push(token);
		this.#generated++;
		return (token === EOS && !this.ignoreEos) || this.#generated >= this.maxNewTokens;
	}
}

/**
 * One verify call's rows: `rows(i)` gives row i's logits (k + 1 rows: after the anchor, after d_0, ...). Each row's
 * choice is kept (onKept is awaited after each, and may stop the page); the call stops at the first choice that is
 * not proposal[i], after row k, or when the page is finished. Returns the tokens kept and whether the page is done.
 */
export async function accept(
	chooser: Chooser,
	proposal: readonly number[],
	rows: (i: number) => Float32Array,
	onKept?: (token: number) => boolean | void | Promise<boolean | void>,
): Promise<{ kept: number[]; done: boolean }> {
	const kept: number[] = [];
	for (let i = 0; i <= proposal.length; i++) {
		const choice = chooser.choose(rows(i));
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
	/** Reader (verify) calls, the first one (the whole page at once) included. */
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
