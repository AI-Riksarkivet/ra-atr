// The adapter's line and the integrated-GPU guess (src/lib/reader/gpu-kind.ts).
//
//   bunx vitest run src/lib/reader/gpu-kind.test.ts
import { expect, test } from 'vitest';
import { adapterNote } from './gpu-kind';

const WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/159.0 Safari/537.36';
const LINUX = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/159.0 Safari/537.36';
const note = (vendor: string, architecture: string, description = '', ua = WIN, fallback = false) =>
	adapterNote({ vendor, architecture, description, isFallbackAdapter: fallback }, ua);

test('integrated: Intel iGPUs, AMD APUs, Qualcomm', () => {
	expect(note('intel', 'xe-lpg').integrated).toBe(true);
	expect(note('intel', 'gen-12lp', 'Intel(R) Iris(R) Xe Graphics').integrated).toBe(true);
	expect(note('intel', 'xe-lpg', 'Intel(R) Arc(TM) Graphics').integrated).toBe(true);
	expect(note('amd', 'rdna-3', 'AMD Radeon(TM) 780M Graphics').integrated).toBe(true);
	expect(note('amd', 'gcn-5', 'AMD Radeon(TM) Graphics').integrated).toBe(true);
	expect(note('qualcomm', 'adreno-7xx').integrated).toBe(true);
});

test('discrete: NVIDIA, Intel Arc cards, AMD Radeon RX; software is not integrated', () => {
	expect(note('nvidia', 'blackwell').integrated).toBe(false);
	expect(note('intel', 'xe-hpg', 'Intel(R) Arc(TM) A770 Graphics').integrated).toBe(false);
	expect(note('amd', 'rdna-3', 'AMD Radeon RX 7900 XTX').integrated).toBe(false);
	expect(note('amd', 'rdna-3').integrated).toBe(false);
	const sw = note('google', 'swiftshader', 'SwiftShader', LINUX, true);
	expect([sw.integrated, sw.software, sw.windows]).toEqual([false, true, false]);
});

test('name and platform', () => {
	expect(note('intel', 'xe-lpg', '').name).toBe('intel · xe-lpg');
	expect(note('', '', '').name).toBe('unknown GPU');
	expect(note('intel', 'xe-lpg').windows).toBe(true);
	expect(note('intel', 'xe-lpg', '', LINUX).windows).toBe(false);
});
