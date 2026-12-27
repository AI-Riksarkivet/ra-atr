import { describe, expect, it, vi } from 'vitest';
import { asExternalData } from './weights';

const bytesOf = (values: Uint16Array | Float32Array) =>
	new Uint8Array(values.buffer as ArrayBuffer, values.byteOffset, values.byteLength);
const singlesOf = (bytes: Uint8Array) => [...new Float32Array(bytes.slice().buffer)];

/** A file in memory. */
function fileOf(bytes: Uint8Array<ArrayBuffer>, { isBfloat16 = false } = {}) {
	const readNow = vi.fn((from?: number, to?: number) => bytes.subarray(from, to));
	return { path: 'weights', size: bytes.byteLength, readNow, isBfloat16 };
}

describe('what the runtime is given for a file with weights', () => {
	it('reads a part of it when that is asked for, and nothing before', () => {
		const file = fileOf(Uint8Array.of(1, 2, 3, 4, 5, 6));
		const [{ path, data }] = asExternalData([file]) as [{ path: string; data: Uint8Array }];
		// The runtime takes nothing else for the bytes themselves.
		expect(data).toBeInstanceOf(Uint8Array);
		expect([path, data.byteLength]).toEqual(['weights', 6]);
		expect(file.readNow).not.toHaveBeenCalled();
		expect([...data.subarray(2, 5)]).toEqual([3, 4, 5]);
		expect(file.readNow.mock.calls).toEqual([[2, 5]]);
	});

	it('has the same in single precision beside it', () => {
		const halves = bytesOf(Uint16Array.of(0x3c00, 0xc000, 0x3555, 0x7c00));
		const [, wide] = asExternalData([fileOf(halves)]);
		expect([wide!.path, wide!.data.byteLength]).toEqual(['weights.wide', 16]);
		expect(singlesOf(wide!.data.subarray(4, 12))).toEqual([-2, 0.333251953125]);
	});

	it('begins where no value could begin', () => {
		const shifted = new Uint8Array(5);
		shifted.set(bytesOf(Uint16Array.of(0x3c00, 0xc000)), 1);
		const [, wide] = asExternalData([fileOf(shifted.subarray(1))]);
		expect(singlesOf(wide!.data.subarray(0, 8))).toEqual([1, -2]);
	});

	it('turns bfloat16 into what the runtime knows, and leaves the file as it is', () => {
		// The upper halves of 1, -2 and a third in single precision.
		const stored = Uint16Array.of(0x3f80, 0xc000, 0x3eab);
		const file = fileOf(bytesOf(stored), { isBfloat16: true });
		const [halves, wide] = asExternalData([file]);
		const read = halves!.data.subarray(0, 6);
		expect([...new Uint16Array(read.slice().buffer)]).toEqual([0x3c00, 0xc000, 0x3558]);
		expect(singlesOf(wide!.data.subarray(0, 12))).toEqual([1, -2, 0.333984375]);
		expect([...stored]).toEqual([0x3f80, 0xc000, 0x3eab]);
	});
});
