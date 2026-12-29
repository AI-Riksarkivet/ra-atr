// ra-atr's own.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PAGE_MODELS } from '../reader-config';
import type { EncoderWeights } from './encoder';
import { decoderGraph, encoderGraphs } from './made-graphs';
import { PACKS } from './types';

const bytes = (text: string) => new TextEncoder().encode(text);
const PUBLISHED = bytes('the published graph');
const BASE = 'https://app.example/graphs/';
const signed = (url: string) => `${url}?signed`;
/** What the site has in the folder. */
let files: Record<string, string>;

beforeEach(async () => {
	const digest = await crypto.subtle.digest('SHA-256', PUBLISHED);
	const hash = Buffer.from(digest).toString('hex');
	files = {
		'graphs.json': JSON.stringify({ '2d0e7b1b': 'another', [hash]: 'mine' }),
		mine: 'its decoder',
		'mine/weights.json': '{"blocks":[]}',
		...Object.fromEntries(
			['head', 'before', 'after', 'tail'].map((step) => [`mine/${step}.onnx`, step]),
		),
	};
	vi.stubGlobal('fetch', async (url: string, { cache }: RequestInit = {}) => {
		// A graph that the browser has kept may belong to a former version of the app.
		if (cache !== 'no-cache') throw new Error('It has to be asked for anew');
		const name = url.replace(BASE, '').replace(/\?signed$/, '');
		if (!url.endsWith('?signed') || !(name in files))
			return new Response('null', { status: 404 });
		return new Response(files[name]);
	});
	return () => vi.unstubAllGlobals();
});

describe('a graph of this site', () => {
	it('is the one that was made from exactly the published one', async () => {
		expect(await decoderGraph(signed, BASE, PUBLISHED)).toEqual(bytes('its decoder'));
		expect(await decoderGraph(signed, BASE, bytes('another revision'))).toBeUndefined();
	});

	it('of the vision encoder comes in its steps, with where their weights are', async () => {
		expect(await encoderGraphs(signed, BASE, PUBLISHED)).toEqual({
			weights: { blocks: [] },
			head: bytes('head'),
			before: bytes('before'),
			after: bytes('after'),
			tail: bytes('tail'),
		});
		expect(await encoderGraphs(signed, BASE, bytes('another revision'))).toBeUndefined();
	});

	it.each(['graphs.json', 'mine/weights.json', 'mine/after.onnx'])(
		'is not there where a part of it is missing: %s',
		async (name) => {
			delete files[name];
			expect(await encoderGraphs(signed, BASE, PUBLISHED)).toBeUndefined();
		},
	);

	it('is not there without a network', async () => {
		vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')));
		expect(await decoderGraph(signed, BASE, PUBLISHED)).toBeUndefined();
	});
});

// Else the page takes the published graphs instead of them, and says nothing of it.
it.each(['reader-decoder/add_outputs.py', 'reader-encoder/cut.py', 'original-reader/graphs.py'])(
	'the graphs of this site are made of the versions that the app reads with: %s',
	(tool) => {
		const revisions = /\b[\da-f]{40}\b/g;
		const read = JSON.stringify(PAGE_MODELS).match(revisions);
		const taken = readFileSync(`../../tools/${tool}`, 'utf8').match(revisions);
		expect(taken?.filter((revision) => !read?.includes(revision))).toEqual([]);
	},
);

describe('the folders of this site', () => {
	const jsonAt = <T>(path: string) => JSON.parse(readFileSync(`static/${path}`, 'utf8')) as T;
	const namedIn = (folder: string) =>
		Object.values(jsonAt<Record<string, string>>(`${folder}/graphs.json`));

	it('hold each graph that they name, and no other', () => {
		for (const folder of ['decoders', 'encoders'])
			expect(readdirSync(`static/${folder}`).toSorted()).toEqual(
				[...namedIn(folder), 'graphs.json'].toSorted(),
			);
	});

	it('hold all steps of each encoder, with a place in the published files for each weight', () => {
		for (const name of namedIn('encoders')) {
			for (const step of ['head', 'before', 'after', 'tail'])
				expect(existsSync(`static/encoders/${name}/${step}.onnx`)).toBe(true);
			const { blocks, inputs, head, tail } = jsonAt<EncoderWeights>(
				`encoders/${name}/weights.json`,
			);
			expect(blocks).toHaveLength(27);
			for (const block of blocks) expect(block).toHaveLength(inputs.length);
			for (const [file, offset, length] of [...blocks.flat(), ...head, ...tail])
				expect([typeof file, offset >= 0, length > 0]).toEqual(['string', true, true]);
		}
	});
});

it('every pack whose decoder the app may read with has its own graph, for the processor as well', () => {
	const made = JSON.parse(readFileSync('static/decoders/graphs.json', 'utf8')) as Record<
		string,
		string
	>;
	const decoders = PACKS.map(({ name, sameFiles }) => sameFiles?.decoder_model_merged ?? name)
		// The page does not choose it by itself: only its vision graph is used, by `fast16v`.
		.filter((name) => name !== 'fast16');
	for (const name of decoders) expect(Object.values(made), name).toContain(`${name}.onnx`);
	for (const file of Object.values(made)) expect(existsSync(`static/decoders/${file}`)).toBe(true);
});
