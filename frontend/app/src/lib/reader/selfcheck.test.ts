// The self-check's logic (src/lib/reader/selfcheck.ts): the inputs equal selfcheck_probe.py's, the comparison and
// its tolerances and the ladder's choices. (Upstream's test also runs the probe graph on onnxruntime-node's CPU against the
// shipped outputs; that part is left out here, with the package it needs.)
//
//   bunx vitest run src/lib/reader/selfcheck.test.ts
import { describe, expect, test } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
	TOLERANCE,
	cacheKey,
	checkForced,
	climb,
	compareSampled,
	describeRung,
	fill,
	judge,
	type FloatType,
	type LadderFacts,
	type ProbeManifest,
	type ProbeOutcome,
} from './selfcheck';
import { PACKS } from './types';

const dir = path.join(import.meta.dirname, '..', '..', '..', 'static', 'selfcheck');
const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'probe.json'), 'utf-8')) as ProbeManifest;
const raw = fs.readFileSync(path.join(dir, 'expected.bin'));
const expected = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);

describe('probe assets', () => {
	test('small', () => {
		const total = fs.readdirSync(dir).reduce((n, f) => n + fs.statSync(path.join(dir, f)).size, 0);
		expect(total).toBeLessThan(350_000); // 0.34 MB with the vision block (version c)
	});
	test('fill() makes the inputs selfcheck_probe.py made', () => {
		for (const input of manifest.inputs) {
			const n = input.dims.reduce((a, b) => a * b, 1);
			const data = fill(input.seed, n);
			expect(Array.from(data.slice(0, 6))).toEqual(manifest.inputHeads[input.name]!);
			let sum = 0;
			for (const x of data) sum += x;
			expect(sum).toBeCloseTo(manifest.inputSums[input.name]!, 6);
			// Multiples of 1/512 in [-2, 2): exact in float16.
			expect(data.every((x) => x >= -2 && x < 2 && Number.isInteger(x * 512))).toBe(true);
		}
	});
	test('expected outputs cover the manifest', () => {
		const last = manifest.outputs.at(-1)!;
		expect(last.offset + last.count).toBe(expected.length);
	});
});

describe('compareSampled and judge', () => {
	const exp = Float32Array.from([0.5, -1, 2, 0]);
	const full = (values: number[], stride: number) => {
		const out = new Float32Array(values.length * stride).fill(99);
		values.forEach((v, j) => (out[j * stride] = v));
		return out;
	};
	test('exact', () => {
		const d = compareSampled(full([0.5, -1, 2, 0], 3), exp, 3);
		expect(d).toEqual({ maxAbs: 0, meanAbs: 0, worstIndex: 0, n: 4 });
		expect(judge('x', 'x', d, 'float32').pass).toBe(true);
	});
	test('the measured exact case passes, the measured wrong case fails', () => {
		// Without subgroups on the software adapter: within 1e-5; with: max 1.7, mean 0.16.
		const ok = { maxAbs: 9e-6, meanAbs: 3e-7, worstIndex: 1, n: 100 };
		const wrong = { maxAbs: 1.7, meanAbs: 0.16, worstIndex: 1, n: 100 };
		for (const f of ['float32', 'float16'] as FloatType[]) {
			expect(judge('x', 'x', ok, f).pass).toBe(true);
			expect(judge('x', 'x', wrong, f).pass).toBe(false);
		}
		// float16 rounding as selfcheck_probe.py's pessimistic emulation (max 8.7e-3, mean 3e-4) passes float16 only.
		const half = { maxAbs: 8.7e-3, meanAbs: 3e-4, worstIndex: 1, n: 100 };
		expect(judge('x', 'x', half, 'float16').pass).toBe(true);
		expect(judge('x', 'x', half, 'float32').pass).toBe(false);
		// A wrong tile alone (large max, small mean) fails too.
		expect(judge('x', 'x', { ...ok, maxAbs: 0.5 }, 'float16').pass).toBe(false);
	});
	test('NaN, infinity and a short output fail', () => {
		expect(judge('x', 'x', compareSampled(full([0.5, Number.NaN, 2, 0], 1), exp, 1), 'float16').pass).toBe(
			false,
		);
		expect(judge('x', 'x', compareSampled(full([0.5, -1, Infinity, 0], 1), exp, 1), 'float16').pass).toBe(
			false,
		);
		expect(judge('x', 'x', compareSampled(Float32Array.from([0.5, -1]), exp, 1), 'float16').pass).toBe(false);
		expect(judge('x', 'x', compareSampled(new Float32Array(0), new Float32Array(0), 1), 'float16').pass).toBe(
			false,
		);
	});
	test('tolerances between the exact and the wrong case', () => {
		expect(TOLERANCE.float32.maxAbs).toBeGreaterThan(1e-5);
		expect(TOLERANCE.float16.maxAbs).toBeLessThan(1.7 / 10);
		expect(TOLERANCE.float16.meanAbs).toBeLessThan(0.16 / 10);
	});
});

/** A fake probe: passes where `good(float, subgroups)` says, and records the calls. */
function fake(good: (float: FloatType, subgroups: boolean) => boolean | 'throw') {
	const calls: string[] = [];
	const probe = async (float: FloatType, subgroups: boolean): Promise<ProbeOutcome> => {
		calls.push(`${float}/${subgroups ? 'sub' : 'nosub'}`);
		const g = good(float, subgroups);
		if (g === 'throw') throw new Error('device lost');
		const d = g ? 1e-6 : 0.2;
		return {
			float,
			subgroups,
			pass: g,
			cases: [
				judge('mha_out', 'vision attention', { maxAbs: d * 10, meanAbs: d, worstIndex: 0, n: 10 }, float),
			],
			seconds: 0.1,
		};
	};
	return { calls, probe };
}
const gpu: LadderFacts = {
	webgpu: true,
	shaderF16: true,
	subgroups: true,
	fallbackPack: 'fp16',
};

describe('ladder', () => {
	// 13 Dec: float16 weights with float32 arithmetic for every adapter (fast32w16); the float16-arithmetic packs
	// are not tried (tags kept on 32 of 65 test pages on WebGPU against 64 for float32).
	test('a: fast32w16 passes as configured without shader-f16, probing float32 (h skipped)', async () => {
		const { calls, probe } = fake(() => true);
		const r = await climb({ ...gpu, shaderF16: false }, probe, 'v');
		expect([r.pack, r.subgroups, r.rung]).toEqual(['fast32w16', true, 'a']);
		expect(calls).toEqual(['float32/sub']);
		expect(r.tried[0]).toMatchObject({
			rung: 'h',
			skipped: 'the adapter has no shader-f16',
		});
	});
	test('a: with shader-f16 but a probe without the vision-block case (attention alone), h is not taken', async () => {
		const { calls, probe } = fake(() => true);
		const r = await climb(gpu, probe, 'v');
		expect([r.pack, r.rung]).toEqual(['fast32w16', 'a']);
		// Each probe once a climb: a reuses h's float32 run.
		expect(calls).toEqual(['float32/sub', 'float16/sub']);
		expect(r.reason).toContain('h failed (the probe has no vision-block case)');
	});
	test('b: subgroups wrong, fast32w16 without them (the container)', async () => {
		const { calls, probe } = fake((_f, sub) => !sub);
		const r = await climb({ ...gpu, shaderF16: false }, probe, 'v');
		expect([r.pack, r.subgroups, r.rung]).toEqual(['fast32w16', false, 'b']);
		expect(calls).toEqual(['float32/sub', 'float32/nosub']);
		expect(r.tried.find((t) => t.rung === 'a')!.outcome!.pass).toBe(false);
	});
	test('no float16-arithmetic pack is tried (only the half-precision vision encoder)', async () => {
		const { probe } = fake(() => false);
		const r = await climb(gpu, probe, 'v');
		expect(r.tried.some((t) => t.pack === 'fast16')).toBe(false);
	});
	test('all fail: d, the old pack, and no failed rung is read with', async () => {
		const { calls, probe } = fake(() => false);
		const r = await climb(gpu, probe, 'v');
		expect([r.pack, r.rung]).toEqual(['fp16', 'd']);
		expect(calls).toEqual(['float32/sub', 'float16/sub', 'float32/nosub']);
		const q = await climb({ ...gpu, shaderF16: false, fallbackPack: 'q8v' }, fake(() => false).probe, 'v');
		expect([q.pack, q.rung]).toEqual(['q8v', 'd']);
	});
	test('a probe that throws counts as failed', async () => {
		const { probe } = fake((_f, sub) => (sub ? 'throw' : true));
		const r = await climb(gpu, probe, 'v');
		expect([r.pack, r.subgroups, r.rung]).toEqual(['fast32w16', false, 'b']);
		expect(r.tried[0]!.outcome!.error).toBe('device lost');
		expect(describeRung(r.tried[0]!)).toContain('FAILED (device lost');
	});
	test('a device without subgroups: b is the same device, skipped', async () => {
		const { calls, probe } = fake(() => false);
		const r = await climb({ ...gpu, subgroups: false }, probe, 'v');
		expect(calls).toEqual(['float32/nosub', 'float16/nosub']);
		expect(r.rung).toBe('d');
	});
	test('no WebGPU: d at once, no probe', async () => {
		const { calls, probe } = fake(() => true);
		const r = await climb({ ...gpu, webgpu: false, noWebgpuReason: 'the CPU (WASM) was chosen' }, probe, 'v');
		expect([r.pack, r.rung, calls.length]).toEqual(['fp16', 'd', 0]);
		expect(r.reason).toContain('WASM');
	});
});

describe('forced pack', () => {
	const pack = (name: string) => PACKS.find((p) => p.name === name)!;
	test('a forced fused pack keeps its pack and shows a failed probe as a warning', async () => {
		const { calls, probe } = fake(() => false);
		const r = await checkForced(pack('fast16'), gpu, probe, 'v');
		expect([r.mode, r.pack, r.subgroups]).toEqual(['forced', 'fast16', true]);
		expect(calls).toEqual(['float16/sub']);
		expect(r.warning).toContain('may be wrong');
	});
	test('a passing probe, no warning; fast32w16 probes float32', async () => {
		const { calls, probe } = fake(() => true);
		const r = await checkForced(pack('fast32w16'), gpu, probe, 'v');
		expect(r.warning).toBeUndefined();
		expect(calls).toEqual(['float32/sub']);
	});
	test('the old layout has no probe', async () => {
		const { calls, probe } = fake(() => true);
		const r = await checkForced(pack('fp16'), gpu, probe, 'v');
		expect([r.pack, r.tried.length, calls.length]).toEqual(['fp16', 0, 0]);
	});
});

test('cache key holds the runtime version, adapter, float type and subgroups', () => {
	const base = {
		runtime: 'onnxruntime-web 1.31.1',
		probeVersion: manifest.version,
		adapter: { vendor: 'v', architecture: 'a', device: 'd', description: 'x' },
		float: 'float16' as FloatType,
		subgroups: true,
	};
	const k = cacheKey(base);
	expect(k).toContain('1.31.1');
	expect(cacheKey({ ...base, runtime: 'onnxruntime-web 1.32.0' })).not.toBe(k);
	expect(cacheKey({ ...base, subgroups: false })).not.toBe(k);
	expect(cacheKey({ ...base, float: 'float32' })).not.toBe(k);
	expect(cacheKey({ ...base, adapter: { ...base.adapter, device: 'e' } })).not.toBe(k);
});

describe('draft packs', () => {
	const pass =
		(draftPass: boolean | undefined) =>
		async (float: FloatType, subgroups: boolean): Promise<ProbeOutcome> => ({
			float,
			subgroups,
			pass: true,
			...(draftPass === undefined ? {} : { draftPass }),
			cases: [],
			seconds: 0,
		});
	test('a passing rung reads with its draft pack when the verify block passes and the draft is wanted', async () => {
		const r = await climb({ ...gpu, draft: true }, pass(true), 'v');
		expect([r.pack, r.rung, r.draft?.used]).toEqual(['fast32w16d', 'a', true]);
		const c = await climb({ ...gpu, shaderF16: false, draft: true }, pass(true), 'v');
		expect([c.pack, c.rung]).toEqual(['fast32w16d', 'a']);
	});
	test('the verify block failed, or no draft wanted, or an older probe result: the plain pack', async () => {
		const failed = await climb({ ...gpu, draft: true }, pass(false), 'v');
		expect([failed.pack, failed.draft?.used]).toEqual(['fast32w16', false]);
		expect(failed.draft?.reason).toContain('verify-block case failed');
		expect((await climb({ ...gpu, draft: false }, pass(true), 'v')).pack).toBe('fast32w16');
		expect((await climb({ ...gpu, draft: true }, pass(undefined), 'v')).pack).toBe('fast32w16');
	});
	test('a forced draft pack whose verify block fails reads with it and warns', async () => {
		const pack = PACKS.find((p) => p.name === 'fast32w16d')!;
		const r = await checkForced(pack, gpu, pass(false), 'v');
		expect(r.pack).toBe('fast32w16d');
		expect(r.warning).toContain('verify-block');
		expect((await checkForced(pack, gpu, pass(true), 'v')).warning).toBeUndefined();
	});
	test('every draft pack names its plain pack, and the probe has its verify-block case', () => {
		for (const p of PACKS.filter((x) => x.draft))
			expect(PACKS.some((x) => x.name === p.draft!.base)).toBe(true);
		expect(manifest.outputs.filter((o) => o.draft).map((o) => o.name)).toEqual(['block_out']);
	});
});

// fast16v (14 Dec): float16 vision, float32 decoder. The float32 probe judges the decoder and the verify block; of
// the float16 probe only its vision attention case counts (its float16 decoder cases are not this pack's).
describe('half-precision vision encoder (fast16v)', () => {
	const half = PACKS.find((p) => p.name === 'fast16v')!;
	const probeWith =
		(vision16: boolean, dec32 = true, block16: boolean | undefined = true) =>
		async (float: FloatType, subgroups: boolean): Promise<ProbeOutcome> => {
			const ok = (good: boolean) => ({
				maxAbs: good ? 1e-6 : 1,
				meanAbs: good ? 1e-7 : 0.2,
				worstIndex: 0,
				n: 10,
			});
			const cases =
				float === 'float32'
					? [
							judge('mha_out', 'vision attention', ok(true), float),
							judge('prefill_out', 'decoder prefill', ok(dec32), float),
							{
								...judge('block_out', 'verify block', ok(true), float),
								draft: true,
							},
						]
					: [
							judge('mha_out', 'vision attention', ok(vision16), float),
							...(block16 === undefined ? [] : [judge('vblock_out', 'vision block', ok(block16), float)]),
							// A float16 decoder case failing must not matter: this pack's decoder is float32.
							judge('prefill_out', 'decoder prefill', ok(false), float),
						];
			const plain = cases.filter((c) => !('draft' in c));
			return {
				float,
				subgroups,
				pass: plain.every((c) => c.pass),
				draftPass: float === 'float32' ? true : undefined,
				cases,
				seconds: 0.1,
			};
		};
	test("files: every file is another pack's", () => {
		expect(half.sameFiles).toEqual({
			vision_encoder: 'fast16',
			decoder_model_merged: 'fast32w16d',
			draft: 'fast32w16d',
			table_t: 'fast32w16d',
		});
		expect(half.float16).toEqual([true, false, false]);
	});
	test('both probes pass: ok, no warning, both shown', async () => {
		const r = await checkForced(half, gpu, probeWith(true), 'v');
		expect([r.ok, r.mode, r.pack, r.warning]).toEqual([true, 'forced', 'fast16v', undefined]);
		expect(r.tried.map((t) => t.outcome?.float)).toEqual(['float32', 'float16']);
		expect(r.tried[1]!.outcome!.cases.map((c) => c.name)).toEqual(['mha_out', 'vblock_out']);
	});
	test('the float16 vision case fails: not ok', async () => {
		const r = await checkForced(half, gpu, probeWith(false), 'v');
		expect(r.ok).toBe(false);
		expect(r.warning).toContain('vision attention');
	});
	test('the float32 decoder case fails: not ok', async () => {
		expect((await checkForced(half, gpu, probeWith(true, false), 'v')).ok).toBe(false);
	});
	test('no shader-f16: no probe (forced: read anyway, as every forced pack)', async () => {
		const r = await checkForced(half, { ...gpu, shaderF16: false }, probeWith(true), 'v');
		expect([r.ok, r.tried.length]).toEqual([true, 0]);
	});
});

// The ladder's rung h (14 Dec): fast16v by itself where the adapter has shader-f16 and the probes pass.
describe('ladder rung h', () => {
	const ok = (good: boolean) => ({
		maxAbs: good ? 1e-6 : 1,
		meanAbs: good ? 1e-7 : 0.2,
		worstIndex: 0,
		n: 10,
	});
	const probe =
		(vision16 = true, block16 = true, dec32 = true) =>
		async (float: FloatType, subgroups: boolean): Promise<ProbeOutcome> => {
			const cases =
				float === 'float32'
					? [judge('mha_out', 'a', ok(true), float), judge('prefill_out', 'p', ok(dec32), float)]
					: [
							judge('mha_out', 'vision attention', ok(vision16), float),
							judge('vblock_out', 'vision block', ok(block16), float),
							judge('prefill_out', 'decoder prefill', ok(false), float),
						];
			return {
				float,
				subgroups,
				pass: cases.every((c) => c.pass),
				draftPass: float === 'float32' ? true : undefined,
				cases,
				seconds: 0,
			};
		};
	test('shader-f16 and every probe passes: fast16v (with the draft), its reason says why', async () => {
		const r = await climb({ ...gpu, draft: true }, probe(), 'v');
		expect([r.pack, r.rung, r.draft?.used]).toEqual(['fast16v', 'h', true]);
		expect(r.reason).toContain('shader-f16');
		expect(r.reason).toContain('vision block');
		expect(describeRung(r.tried[1]!)).toContain('probe passed');
	});
	test('no draft wanted: its plain base', async () => {
		const r = await climb({ ...gpu, draft: false }, probe(), 'v');
		expect([r.pack, r.rung]).toEqual(['mix_v16_d32', 'h']);
	});
	test('the float16 vision block fails: the default (fast32w16d), and why', async () => {
		const r = await climb({ ...gpu, draft: true }, probe(true, false), 'v');
		expect([r.pack, r.rung]).toEqual(['fast32w16d', 'a']);
		expect(r.reason).toContain('h failed (float16: vision block');
	});
	test('the float16 attention fails, or the float32 decoder: not h', async () => {
		expect((await climb({ ...gpu, draft: true }, probe(false), 'v')).rung).toBe('a');
		expect((await climb({ ...gpu, draft: true }, probe(true, true, false), 'v')).rung).toBe('d');
	});
	test('no shader-f16: h skipped, the default', async () => {
		const r = await climb({ ...gpu, shaderF16: false, draft: true }, probe(), 'v');
		expect([r.pack, r.rung]).toEqual(['fast32w16d', 'a']);
		expect(describeRung(r.tried[0]!)).toContain('skipped, the adapter has no shader-f16');
	});
	test("a case's own limits replace the float type's", () => {
		const d = { maxAbs: 0.08, meanAbs: 0.003, worstIndex: 0, n: 10 };
		expect(judge('vblock_out', 'b', d, 'float16').pass).toBe(false);
		expect(judge('vblock_out', 'b', d, 'float16', { maxAbs: 0.1, meanAbs: 0.004 }).pass).toBe(true);
	});
	test('the shipped probe has the vision block, with float16 limits', () => {
		expect(manifest.outputs.map((o) => o.name)).toContain('vblock_out');
		const limits = manifest.tolerance?.vblock_out?.float16;
		expect(limits?.maxAbs).toBeGreaterThan(0);
		expect(limits?.meanAbs).toBeGreaterThan(0);
	});
});
