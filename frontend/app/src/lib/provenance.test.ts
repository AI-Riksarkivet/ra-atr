import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import {
	FINDER_NETWORKS,
	finderWeights,
	PICTURE_KINDS_FILES,
	PICTURE_MEANING_FILES,
	SAGA,
	SMALL,
	TAGGER_FILES,
} from '@ra-atr/reading';
import { expect, it } from 'vitest';
import { FINDER_FILES, MODEL_PROFILES } from './model-config';
import { PAGE_MODELS } from './reader-config';

/** The page that says what each model was made from, and how to make it again. */
const PAGE = 'docs/architecture/provenance.md';
const page = readFileSync(`../../${PAGE}`, 'utf8');

const addresses = JSON.stringify([
	FINDER_FILES,
	Object.values(MODEL_PROFILES).map(({ baseUrl }) => baseUrl),
	PAGE_MODELS,
	TAGGER_FILES,
	PICTURE_KINDS_FILES,
	PICTURE_MEANING_FILES,
	SAGA.files,
	SMALL.files,
	FINDER_NETWORKS.map(finderWeights),
]);
const loaded = new Map(
	[...addresses.matchAll(/huggingface\.co\/([^/"]+\/[^/"]+)\/resolve\/([0-9a-f]{40})/g)].map(
		([, repo = '', revision = '']) => [repo, revision],
	),
);

it('knows of the models that the app loads', () => {
	expect(loaded.size).toBeGreaterThanOrEqual(12);
});

// Whoever gives the app another version of a model says there what that one was made from.
it.each([...loaded])(
	'says what %s was made from, in the version that is loaded',
	(repo, revision) => {
		const named = [
			...page.matchAll(/huggingface\.co\/([^/\s)]+\/[^/\s)]+)\/tree\/([0-9a-f]{40})/g),
		];
		const versions = named.filter(([, name]) => name === repo).map(([, , version]) => version);
		expect(new Set(versions), PAGE).toEqual(new Set([revision]));
	},
);

const GRAPHS = '../packages/reading/graphs/';
it.each(readdirSync(GRAPHS).filter((name) => name.endsWith('.onnx')))(
	'has the checksum of %s, which comes with the app',
	(name) => {
		const sum = createHash('sha256')
			.update(readFileSync(GRAPHS + name))
			.digest('hex');
		expect(page, `${name} is another file now: ${PAGE}`).toContain(sum);
	},
);
