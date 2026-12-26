/**
 * A model in one file, as the runtime takes it with the least memory.
 *
 * Handed the file as it is, the runtime copies it into its own memory, reads the graph out of that with the weights in
 * it, and then makes its tensors: three times the size of the file at once, of the 4 GB that WebAssembly has at most.
 * A graph whose weights are said to lie elsewhere has them fetched one by one. So the graph is written anew, with the
 * place in the file for every weight, and the file itself stays where it is.
 *
 * The format is that of ONNX (onnx.proto): fields of protobuf, each a tag, a length and its bytes.
 */
export interface Apart {
	graph: Uint8Array<ArrayBuffer>;
	externalData: { path: string; data: Uint8Array<ArrayBuffer> }[];
}

const GRAPH_OF_MODEL = 7;
const WEIGHT_OF_GRAPH = 5;
/** Of a weight (TensorProto). */
const BYTES = 9;
const ELSEWHERE = 13;
const LOCATION = 14;
const EXTERNAL = 1;
/** Weights smaller than this stay: the runtime looks at some of them, a shape for one, before it fetches any. */
const SMALL = 1024;

/** The kinds of field that are met on the way to a weight: a number, and bytes with their length before them. */
const NUMBER = 0;
const LENGTH_FIRST = 2;

const FILE = 'model';

interface Field {
	number: number;
	/** Of the whole field, and of what it holds. */
	start: number;
	from: number;
	to: number;
}

/** The fields that lie one after the other in this part of the file. */
function* fieldsOf(file: Uint8Array, from: number, to: number): Generator<Field> {
	let at = from;
	const varint = (): number => {
		let value = 0;
		for (let factor = 1; at < to; factor *= 128) {
			const byte = file[at++];
			value += (byte & 127) * factor;
			if (byte < 128) return value;
		}
		throw new Error('A number breaks off.');
	};
	while (at < to) {
		const start = at;
		const tag = varint();
		const kind = tag & 7;
		if (kind !== NUMBER && kind !== LENGTH_FIRST) throw new Error('A field of another kind.');
		const length = kind === LENGTH_FIRST ? varint() : 0;
		const inside = at;
		if (kind === NUMBER) varint();
		at += length;
		if (at > to) throw new Error('A field breaks off.');
		yield { number: Math.floor(tag / 8), start, from: inside, to: at };
	}
}

const text = new TextEncoder();

function varint(value: number): number[] {
	const bytes: number[] = [];
	for (; value > 127; value = Math.floor(value / 128)) bytes.push((value % 128) | 128);
	return [...bytes, value];
}

/** A field of these pieces, as pieces. */
function field(number: number, pieces: readonly Uint8Array[]): Uint8Array[] {
	const length = pieces.reduce((sum, { length }) => sum + length, 0);
	return [new Uint8Array([...varint(number * 8 + LENGTH_FIRST), ...varint(length)]), ...pieces];
}

/** Where a weight lies in the file, in the words of ONNX. */
function place(from: number, to: number): Uint8Array[] {
	const said = { location: FILE, offset: `${from}`, length: `${to - from}` };
	return Object.entries(said).flatMap(([key, value]) =>
		field(ELSEWHERE, [...field(1, [text.encode(key)]), ...field(2, [text.encode(value)])]),
	);
}

/** The graph and the weights of a model's file. One that is not understood goes on as it is: the runtime judges it. */
export function weightsApart(file: Uint8Array<ArrayBuffer>): Apart {
	try {
		return { graph: graphOf(file), externalData: [{ path: FILE, data: file }] };
	} catch {
		return { graph: file, externalData: [] };
	}
}

function graphOf(file: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer> {
	const same = ({ start, to }: Field) => file.subarray(start, to);
	const weight = (whole: Field): Uint8Array[] => {
		const fields = [...fieldsOf(file, whole.from, whole.to)];
		const bytes = fields.find(({ number }) => number === BYTES);
		if (!bytes || bytes.to - bytes.from < SMALL) return [same(whole)];
		return field(WEIGHT_OF_GRAPH, [
			...fields.filter((one) => one !== bytes).map(same),
			...place(bytes.from, bytes.to),
			new Uint8Array([...varint(LOCATION * 8), EXTERNAL]),
		]);
	};
	const graph = (whole: Field) =>
		field(
			GRAPH_OF_MODEL,
			[...fieldsOf(file, whole.from, whole.to)].flatMap((one) =>
				one.number === WEIGHT_OF_GRAPH ? weight(one) : [same(one)],
			),
		);
	return joined(
		[...fieldsOf(file, 0, file.length)].flatMap((one) =>
			one.number === GRAPH_OF_MODEL ? graph(one) : [same(one)],
		),
	);
}

function joined(pieces: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
	const all = new Uint8Array(pieces.reduce((sum, { length }) => sum + length, 0));
	let at = 0;
	for (const piece of pieces) {
		all.set(piece, at);
		at += piece.length;
	}
	return all;
}
