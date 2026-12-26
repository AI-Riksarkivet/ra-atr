// @vitest-environment node
import * as ort from 'onnxruntime-web';
import { expect, it } from 'vitest';
import { weightsApart } from './weights-apart.ts';

const varint = (value: number): number[] =>
	value < 128 ? [value] : [(value % 128) | 128, ...varint(Math.floor(value / 128))];
const field = (number: number, bytes: Iterable<number>): number[] => {
	const all = [...bytes];
	return [...varint(number * 8 + 2), ...varint(all.length), ...all];
};
const numbered = (number: number, value: number) => [...varint(number * 8), ...varint(value)];
const named = (number: number, name: string) => field(number, new TextEncoder().encode(name));

const FLOAT = 1;
const INT64 = 7;
const tensor = (name: string, type: number, dims: number[], values: number[]) => [
	...dims.flatMap((size) => numbered(1, size)),
	...numbered(2, type),
	...named(8, name),
	...values,
];
const node = (kind: string, inputs: string[], output: string) => [
	...inputs.flatMap((name) => named(1, name)),
	...named(2, output),
	...named(4, kind),
];
const value = (name: string, dims: number[]) => {
	const shape = dims.flatMap((size) => field(1, numbered(1, size)));
	return [...named(1, name), ...field(2, field(1, [...numbered(1, FLOAT), ...field(2, shape)]))];
};

const ADDED = Float32Array.from({ length: 512 }, (_, i) => i * i);
const ROWS = new BigInt64Array([2n, 256n]);

/**
 * A model that adds 512 weights to a picture of 512 values, and one more to all, and puts them in rows. That one is
 * written as numbers and not as bytes, and how many rows there are is a weight too.
 */
const model = new Uint8Array([
	...numbered(1, 8),
	...field(7, [
		...field(1, node('Add', ['picture', 'added'], 'part')),
		...field(1, node('Add', ['part', 'more'], 'sum')),
		...field(1, node('Reshape', ['sum', 'rows'], 'out')),
		...named(2, 'graph'),
		...field(5, tensor('added', FLOAT, [512], field(9, new Uint8Array(ADDED.buffer)))),
		...field(5, tensor('more', FLOAT, [1], field(4, new Uint8Array(new Float32Array([2]).buffer)))),
		...field(5, tensor('rows', INT64, [2], field(9, new Uint8Array(ROWS.buffer)))),
		...field(11, value('picture', [512])),
		...field(12, value('out', [2, 256])),
	]),
	...field(8, numbered(2, 13)),
]);

async function run(
	file: Uint8Array<ArrayBuffer>,
	externalData: { path: string; data: Uint8Array }[],
) {
	ort.env.wasm.numThreads = 1;
	const session = await ort.InferenceSession.create(file, {
		executionProviders: ['wasm'],
		externalData,
	});
	const { out } = await session.run({
		picture: new ort.Tensor('float32', new Float32Array(512).fill(0.5), [512]),
	});
	return [out.dims, out.data];
}

it('the runtime computes the same with the weights in the file as with the file itself', async () => {
	const { graph, externalData } = weightsApart(model);
	const wanted = [[2, 256], ADDED.map((weight) => weight + 2.5)];
	expect(await run(model, [])).toEqual(wanted);
	expect(await run(graph, externalData)).toEqual(wanted);
});

it('the graph is written without its large weights, and the file is not copied', () => {
	const { graph, externalData } = weightsApart(model);
	expect(graph.length).toBeLessThan(model.length - ADDED.byteLength + 100);
	expect(externalData[0].data).toBe(model);
});

it.each([
	['an answer of a web server', new TextEncoder().encode('<!doctype html><title>404</title>')],
	['the beginning of a model', model.slice(0, 1000)],
	['a model that ends in the middle of a number', new Uint8Array([...model, 0x88])],
	['a model with a field of an unknown kind', new Uint8Array([...model, 0x0b])],
	['nothing at all', new Uint8Array()],
])('%s goes on to the runtime as it is', (_, file) => {
	const { graph } = weightsApart(file);
	expect([...graph]).toEqual([...file]);
});
