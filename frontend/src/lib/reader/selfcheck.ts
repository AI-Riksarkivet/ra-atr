/**
 * The start-up self-check of the fused packs and the ladder that picks the pack by it (13 Dec).
 *
 * The fused packs (`fast16`, `fast32`, ...) run their attention as one MultiHeadAttention node a vision block and
 * a GroupQueryAttention node a decoder layer. On the GPU-less test container's software WebGPU adapter those nodes
 * gave wrong numbers when the device had the `subgroups` feature (mean error 0.16-0.23 against the CPU) and exact
 * ones (1e-5) without it. Whether a real GPU's driver does the same is not known, so before the first page the
 * worker runs a tiny graph with those nodes (static/selfcheck/, made by runs/htr/onnx/selfcheck_probe.py) on the
 * WebGPU device as it will read with, and compares it with outputs computed once on the CPU in float32.
 *
 * The ladder, when no pack is forced (`?pack=`), 14 Dec:
 *   h   fast16v (the vision encoder in float16, the rest float32) on WebGPU as configured: only with shader-f16,
 *       when the float32 probe passes (decoder, verify block) and the float16 probe's vision cases pass (the
 *       attention and a whole vision block: LayerNorm, the MatMuls at the real widths, GELU)
 *   a   fast32w16d (float16 weights, float32 arithmetic) on WebGPU as configured
 *   b   the same on a device without subgroups (as `subgroups=0`)
 *   d   the old layout: fp16 (q8v on a hardware adapter without shader-f16), as before the fused packs
 * The first rung whose probe passes is taken; a rung whose probe failed is never read with.
 *
 * The draft (13 Dec): the probe also runs the verify decoder's attention over a block of 17 rows with past in a
 * static cache (outputs marked `draft` in probe.json). They do not decide the rung; when they pass (and the draft
 * is wanted, `draft=K` with K > 0) the rung reads with its draft pack (fast32w16 -> fast32w16d, mix_v16_d32 ->
 * fast16v), else with the plain one. A wrong draft only costs speed; a wrong verify call costs text, hence the check.
 *
 * Everything here is plain logic without the runtime, so that `bun test` can run it.
 */
import type { PackName } from './types';

export type FloatType = 'float32' | 'float16';

/** static/selfcheck/probe.json. */
export interface ProbeManifest {
	version: string;
	graphs: Record<FloatType, string>;
	inputs: { name: string; seed: number; dims: number[] }[];
	outputs: {
		name: string;
		label: string;
		dims: number[];
		stride: number;
		offset: number;
		count: number;
		/** The draft path's verify block: judged apart (draftPass), not for the rung. */
		draft?: boolean;
	}[];
	inputSums: Record<string, number>;
	inputHeads: Record<string, number[]>;
	/** Limits of single outputs in place of TOLERANCE (version c: the vision block's float16 limits). */
	tolerance?: Record<string, Partial<Record<FloatType, { maxAbs: number; meanAbs: number }>>> | undefined;
}

/**
 * Largest and mean absolute error a probe output may have against the float32 CPU outputs. float32: the WebGPU
 * provider without subgroups was within 1e-5 of the CPU on these nodes; float16: a numpy emulation with every
 * intermediate rounded to float16 and the weighted sum accumulated in float16 landed at most 8.7e-3 (mean 3e-4)
 * from float32 on these inputs (selfcheck_probe.py), onnxruntime's CPU float16 graph 5e-4. The wrong case
 * (subgroups on the software adapter) was 1.7-3.6 at most and 0.16-0.23 on average.
 */
export const TOLERANCE: Record<FloatType, { maxAbs: number; meanAbs: number }> = {
	float32: { maxAbs: 1e-3, meanAbs: 1e-4 },
	float16: { maxAbs: 5e-2, meanAbs: 2e-3 },
};

/**
 * The probe's inputs: element i of the tensor with this seed is a hash of i and the seed (murmur3's 32-bit
 * finaliser), its top 11 bits as a multiple of 1/512 in [-2, 2), exact in float16 too. selfcheck_probe.py makes
 * the same numbers.
 */
export function fill(seed: number, n: number): Float32Array {
	const out = new Float32Array(n);
	for (let i = 0; i < n; i++) {
		let h = (Math.imul(i, 0x9e3779b1) + seed) >>> 0;
		h ^= h >>> 16;
		h = Math.imul(h, 0x85ebca6b);
		h ^= h >>> 13;
		h = Math.imul(h, 0xc2b2ae35);
		h ^= h >>> 16;
		out[i] = ((h >>> 21) - 1024) / 512;
	}
	return out;
}

export interface Difference {
	maxAbs: number;
	meanAbs: number;
	/** Index (in the full output) of the largest difference. */
	worstIndex: number;
	/** Values compared. */
	n: number;
}

/**
 * Every `stride`-th value of `actual` against the expected samples. A NaN or infinite value counts as an infinite
 * difference; an output with too few values, too.
 */
export function compareSampled(
	actual: ArrayLike<number>,
	expected: ArrayLike<number>,
	stride: number,
): Difference {
	let max = 0;
	let sum = 0;
	let worst = -1;
	for (let j = 0; j < expected.length; j++) {
		const i = j * stride;
		const a = i < actual.length ? Number(actual[i]) : Number.NaN;
		let d = Math.abs(a - Number(expected[j]));
		if (!Number.isFinite(d)) d = Number.POSITIVE_INFINITY;
		sum += d;
		if (d > max || worst < 0) {
			max = d;
			worst = i;
		}
	}
	return {
		maxAbs: max,
		meanAbs: expected.length ? sum / expected.length : Number.POSITIVE_INFINITY,
		worstIndex: worst,
		n: expected.length,
	};
}

export interface CaseResult extends Difference {
	name: string;
	label: string;
	pass: boolean;
	/** A draft-path case. */
	draft?: boolean | undefined;
}

/** The draft pack of each fused rung's pack. */
export const DRAFT_OF: Partial<Record<PackName, PackName>> = {
	fast32w16: 'fast32w16d',
	mix_v16_d32: 'fast16v',
};

/** pass and draftPass of a probe's cases (an error fails both). */
export function verdict(
	cases: readonly CaseResult[],
	error?: string,
): { pass: boolean; draftPass?: boolean } {
	const plain = cases.filter((c) => !c.draft);
	const draft = cases.filter((c) => c.draft);
	return {
		pass: !error && plain.length > 0 && plain.every((c) => c.pass),
		...(draft.length ? { draftPass: !error && draft.every((c) => c.pass) } : {}),
	};
}

export function judge(
	name: string,
	label: string,
	diff: Difference,
	float: FloatType,
	limits?: { maxAbs: number; meanAbs: number },
): CaseResult {
	const tol = limits ?? TOLERANCE[float];
	return {
		name,
		label,
		...diff,
		pass: diff.n > 0 && diff.maxAbs <= tol.maxAbs && diff.meanAbs <= tol.meanAbs,
	};
}

/** One run of the probe graph of one float type on one device. */
export interface ProbeOutcome {
	float: FloatType;
	/** The device had the subgroups feature. */
	subgroups: boolean;
	/** The cases of the plain packs (vision attention, decoder prefill and step) all pass. */
	pass: boolean;
	/** The draft path's cases (the verify block) pass; undefined when the probe had none. */
	draftPass?: boolean | undefined;
	cases: CaseResult[];
	/** Why it did not run, or why it fails though the numbers may match (attention not on WebGPU). */
	error?: string | undefined;
	/** Date.now() of the run whose result this is, when it came from the browser's cache. */
	cachedAt?: number | undefined;
	seconds: number;
}

export type RungId = 'h' | 'a' | 'b' | 'c1' | 'c2' | 'd';

export interface RungReport {
	rung: RungId;
	pack: PackName;
	/** The device of this rung has the subgroups feature. */
	subgroups: boolean;
	outcome?: ProbeOutcome | undefined;
	/** Why the rung was not tried. */
	skipped?: string | undefined;
}

/** What the page shows in Details: which pack, on which device, and why. */
export interface SelfCheckReport {
	/** `ladder`: chosen by the self-check; `forced`: `?pack=` (the probe still runs and is shown). */
	mode: 'ladder' | 'forced';
	pack: PackName;
	/** The pack reads on a device with the subgroups feature. */
	subgroups: boolean;
	rung?: RungId | undefined;
	reason: string;
	tried: RungReport[];
	/** A forced pack whose probe failed: its readings may be wrong. */
	warning?: string | undefined;
	probeVersion: string;
	/** Whether the pack read with has the draft, and why (or why not). */
	draft?: { used: boolean; reason: string } | undefined;
}

export interface LadderFacts {
	/** The pack will run on WebGPU (else WASM: no probe, rung d). */
	webgpu: boolean;
	/** Why not WebGPU, when it is not. */
	noWebgpuReason?: string | undefined;
	shaderF16: boolean;
	/** The device as configured has the subgroups feature (the adapter has it and `subgroups=0` was not given). */
	subgroups: boolean;
	/** Rung d's pack. */
	fallbackPack: PackName;
	/** The draft is wanted (`draft=K`, K > 0): a passing rung reads with its draft pack when the block case passes. */
	draft?: boolean | undefined;
}

export type Probe = (float: FloatType, subgroups: boolean) => Promise<ProbeOutcome>;

/** A probe that throws counts as failed. */
async function safely(probe: Probe, float: FloatType, subgroups: boolean): Promise<ProbeOutcome> {
	try {
		return await probe(float, subgroups);
	} catch (e) {
		return {
			float,
			subgroups,
			pass: false,
			cases: [],
			error: e instanceof Error ? e.message : String(e),
			seconds: 0,
		};
	}
}

/** In words: why a probe failed. */
export function failure(outcome: ProbeOutcome): string {
	if (outcome.error) return outcome.error;
	const bad = outcome.cases.filter((c) => !c.pass && !c.draft);
	return bad.map((c) => `${c.label}: largest error ${fmt(c.maxAbs)}, mean ${fmt(c.meanAbs)}`).join('; ');
}

export const fmt = (x: number) =>
	Number.isFinite(x) ? (x === 0 ? '0' : x.toExponential(1)) : 'not a number';

/** Climb the ladder: the first rung whose probe passes. */
export async function climb(
	facts: LadderFacts,
	probe: Probe,
	probeVersion: string,
): Promise<SelfCheckReport> {
	const tried: RungReport[] = [];
	const report = (pack: PackName, subgroups: boolean, rung: RungId, reason: string): SelfCheckReport => ({
		mode: 'ladder',
		pack,
		subgroups,
		rung,
		reason,
		tried,
		probeVersion,
	});
	if (!facts.webgpu) {
		const why = facts.noWebgpuReason ?? 'not on WebGPU';
		tried.push({ rung: 'd', pack: facts.fallbackPack, subgroups: false });
		return report(
			facts.fallbackPack,
			false,
			'd',
			`${why}: the fused packs are for WebGPU, so the ${facts.fallbackPack} pack`,
		);
	}
	// One run of each probe a climb (the worker keeps results in IndexedDB, but `selfcheck=fresh` would run twice).
	const runs = new Map<string, Promise<ProbeOutcome>>();
	const once: Probe = (float, subgroups) => {
		const key = `${float}/${subgroups}`;
		let run = runs.get(key);
		if (!run) runs.set(key, (run = safely(probe, float, subgroups)));
		return run;
	};
	const failed: string[] = [];
	// h (14 Dec): the half-precision vision encoder first, where it is safe: 0.70-0.75 of the default's wait on an
	// Intel Iris Xe, CER 3.81 % against 3.83 % on the 65 test pages (NVIDIA); its decoder is the default's.
	if (!facts.shaderF16) {
		tried.push({
			rung: 'h',
			pack: 'mix_v16_d32',
			subgroups: facts.subgroups,
			skipped: 'the adapter has no shader-f16',
		});
		failed.push('h skipped: the adapter has no shader-f16');
	} else {
		const full = await once('float32', facts.subgroups);
		const half = visionPart(await once('float16', facts.subgroups));
		tried.push({
			rung: 'h',
			pack: 'mix_v16_d32',
			subgroups: facts.subgroups,
			outcome: full,
		});
		tried.push({
			rung: 'h',
			pack: 'mix_v16_d32',
			subgroups: facts.subgroups,
			outcome: half,
		});
		// The ladder takes it only with the whole-block case (probe version c), never on attention alone.
		const block = half.cases.some((c) => c.name === 'vblock_out');
		if (full.pass && half.pass && block) {
			const made = report(
				'mix_v16_d32',
				facts.subgroups,
				'h',
				"the adapter has shader-f16 and the float16 probe's vision cases (attention, vision block) and the float32 probe (decoder) passed: the half-precision vision encoder",
			);
			made.draft = draftChoice(facts, full, 'mix_v16_d32');
			if (made.draft.used) made.pack = DRAFT_OF.mix_v16_d32!;
			return made;
		}
		failed.push(
			`h failed (${
				[full, half]
					.filter((o) => !o.pass)
					.map((o) => `${o.float}: ${failure(o)}`)
					.join('; ') || 'the probe has no vision-block case'
			})`,
		);
	}
	// Float16 weights, float32 arithmetic, for every adapter (13 Dec): float16 arithmetic on WebGPU kept every box
	// and class tag on 32 of 65 test pages against 64 for float32 (one NVIDIA card), so the float16-compute packs
	// (fast16, fast16d) are no longer tried here; ?pack= still loads them.
	const rungs: {
		rung: RungId;
		pack: PackName;
		float: FloatType;
		subgroups: boolean;
	}[] = [
		{
			rung: 'a',
			pack: 'fast32w16',
			float: 'float32',
			subgroups: facts.subgroups,
		},
		{ rung: 'b', pack: 'fast32w16', float: 'float32', subgroups: false },
	];
	for (const r of rungs) {
		if (r.float === 'float16' && !facts.shaderF16) {
			tried.push({
				rung: r.rung,
				pack: r.pack,
				subgroups: r.subgroups,
				skipped: 'the adapter has no shader-f16',
			});
			continue;
		}
		if ((r.rung === 'b' || r.rung === 'c2') && !facts.subgroups) {
			tried.push({
				rung: r.rung,
				pack: r.pack,
				subgroups: false,
				skipped: 'the same device as the rung before (no subgroups already)',
			});
			continue;
		}
		const outcome = await once(r.float, r.subgroups);
		tried.push({ rung: r.rung, pack: r.pack, subgroups: r.subgroups, outcome });
		if (outcome.pass) {
			const how = r.subgroups ? 'with subgroups' : 'without subgroups';
			const before = failed.length ? ` (${failed.join('; ')})` : '';
			const made = report(r.pack, r.subgroups, r.rung, `the ${r.float} probe passed ${how}${before}`);
			made.draft = draftChoice(facts, outcome, r.pack);
			if (made.draft.used) made.pack = DRAFT_OF[r.pack]!;
			return made;
		}
		failed.push(`${r.rung} failed`);
	}
	return report(
		facts.fallbackPack,
		facts.subgroups,
		'd',
		`no fused rung passed its probe (${failed.length ? failed.join(', ') : 'none could be tried'}): the ${facts.fallbackPack} pack`,
	);
}

/** Whether a passing rung reads with its draft pack. */
function draftChoice(
	facts: LadderFacts,
	outcome: ProbeOutcome,
	pack: PackName,
): { used: boolean; reason: string } {
	if (!facts.draft) return { used: false, reason: 'no draft wanted (draft=0)' };
	if (!DRAFT_OF[pack]) return { used: false, reason: `${pack} has no draft pack` };
	if (outcome.draftPass === undefined)
		return {
			used: false,
			reason: 'the probe had no verify-block case (an older result)',
		};
	if (!outcome.draftPass)
		return {
			used: false,
			reason: `the verify-block case failed (${draftFailure(outcome)}): the plain pack`,
		};
	return { used: true, reason: 'the verify-block case passed' };
}

function draftFailure(outcome: ProbeOutcome): string {
	return outcome.cases
		.filter((c) => c.draft && !c.pass)
		.map((c) => `${c.label}: largest error ${fmt(c.maxAbs)}, mean ${fmt(c.meanAbs)}`)
		.join('; ');
}

/**
 * The probe outputs a float16 vision encoder is judged by: the attention (MultiHeadAttention) and, from probe
 * version c (14 Dec), a whole vision block. An older probe has the first only.
 */
export const VISION_CASES: readonly string[] = ['mha_out', 'vblock_out'];

/**
 * A pack whose vision encoder computes in float16 and whose decoder in float32 (fast16v): the float32 probe judges
 * the decoder's cases and the verify block, the float16 probe's vision attention case the encoder. Both must pass.
 */
export const visionOnlyFloat16 = (pack: { float16: readonly boolean[] }) =>
	pack.float16[0] === true && pack.float16[2] !== true;

/** The float16 probe cut to its vision cases (the decoder of a vision-only float16 pack is float32). */
export function visionPart(outcome: ProbeOutcome): ProbeOutcome {
	const cases = outcome.cases.filter((c) => VISION_CASES.includes(c.name));
	return {
		...outcome,
		cases,
		pass: !outcome.error && cases.length > 0 && cases.every((c) => c.pass),
		draftPass: undefined,
	};
}

/** A forced pack (`?pack=`): its probe when it has fused attention on WebGPU; never a different pack. */
export async function checkForced(
	pack: {
		name: PackName;
		fused?: boolean | undefined;
		float16: readonly boolean[];
		draft?: unknown;
	},
	facts: LadderFacts,
	probe: Probe,
	probeVersion: string,
): Promise<SelfCheckReport & { ok: boolean }> {
	const base = {
		mode: 'forced' as const,
		pack: pack.name,
		subgroups: facts.subgroups,
		probeVersion,
	};
	const why = 'forced by ?pack=';
	if (!pack.fused)
		return {
			...base,
			ok: true,
			reason: `${why}; no fused attention in this pack, no probe`,
			tried: [],
		};
	if (!facts.webgpu)
		return {
			...base,
			ok: true,
			reason: `${why}; ${facts.noWebgpuReason ?? 'not on WebGPU'}: no probe`,
			tried: [],
		};
	const halfVision = visionOnlyFloat16(pack);
	const float: FloatType = pack.float16[0] && !halfVision ? 'float16' : 'float32';
	if (pack.float16[0] && !facts.shaderF16)
		return {
			...base,
			ok: true,
			reason: `${why}; the adapter has no shader-f16 (its graphs cannot run on WebGPU): no probe`,
			tried: [],
		};
	const outcome = await safely(probe, float, facts.subgroups);
	const tried: RungReport[] = [{ rung: 'a', pack: pack.name, subgroups: facts.subgroups, outcome }];
	let pass = outcome.pass;
	let what = `the ${float} attention probe`;
	if (halfVision) {
		const half = visionPart(await safely(probe, 'float16', facts.subgroups));
		tried.push({
			rung: 'a',
			pack: pack.name,
			subgroups: facts.subgroups,
			outcome: half,
		});
		pass = pass && half.pass;
		what = `the float32 probe (decoder) and the float16 vision cases`;
	}
	if (pack.draft && pass && outcome.draftPass !== true)
		return {
			...base,
			ok: false,
			reason: `${why}; ${what} passed, the verify-block case did not`,
			tried,
			draft: { used: true, reason: 'forced' },
			warning: `The GPU self-check's verify-block case failed for ${pack.name} (${draftFailure(outcome) || 'not run'}): its readings may be wrong. Without ?pack= the page picks a pack that passes.`,
		};
	const draft = pack.draft ? { draft: { used: true, reason: 'forced' } } : {};
	const failed = tried
		.map((r) => r.outcome)
		.filter((o): o is ProbeOutcome => !!o && !o.pass)
		.map(failure)
		.join('; ');
	return pass
		? { ...base, ...draft, ok: true, reason: `${why}; ${what} passed`, tried }
		: {
				...base,
				...draft,
				ok: false,
				reason: `${why}; ${what} FAILED`,
				tried,
				warning: `The GPU self-check failed for ${pack.name} (${failed}): its readings may be wrong. Without ?pack= the page picks a pack that passes.`,
			};
}

/** The cache key of one probe result: runtime version, probe version, adapter, float type, subgroups, options. */
export function cacheKey(parts: {
	runtime: string;
	probeVersion: string;
	adapter: {
		vendor: string;
		architecture: string;
		device: string;
		description: string;
	};
	float: FloatType;
	subgroups: boolean;
	options?: Record<string, unknown>;
}): string {
	const a = parts.adapter;
	return JSON.stringify([
		parts.runtime,
		parts.probeVersion,
		a.vendor,
		a.architecture,
		a.device,
		a.description,
		parts.float,
		parts.subgroups,
		parts.options ?? {},
	]);
}

/** One rung of a report, in a line, for Details and the Timings text. */
export function describeRung(r: RungReport): string {
	const where = `${r.pack}, ${r.subgroups ? 'subgroups on' : 'subgroups off'}`;
	if (r.skipped) return `${r.rung}. ${where}: skipped, ${r.skipped}`;
	if (!r.outcome) return `${r.rung}. ${where}: no probe`;
	const o = r.outcome;
	const worst = o.cases.reduce((m, c) => Math.max(m, c.maxAbs), 0);
	const cached = o.cachedAt
		? `, cached from ${new Date(o.cachedAt).toISOString().slice(0, 16).replace('T', ' ')}`
		: '';
	const draft =
		o.draftPass === undefined
			? ''
			: o.draftPass
				? '; verify block passed'
				: `; verify block FAILED (${draftFailure(o)})`;
	return o.pass
		? `${r.rung}. ${where}: probe passed (largest error ${fmt(worst)}${draft}${cached})`
		: `${r.rung}. ${where}: probe FAILED (${failure(o)}${draft}${cached})`;
}
