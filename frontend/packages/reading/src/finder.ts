/**
 * Looks at a scan and says which pages it shows: whether it is an opening and where its fold is, and which way up its
 * pages stand. Two small networks do that, on the processor; a small picture of the scan is enough for them.
 *
 * Their weights are the published files, at one revision; the graphs that run them (`graphs/`, made by tools/page-prep)
 * name places in those files, so the revision and the graphs move together.
 */
import { isOpening, openingIn, turnIn, type Finding } from './finding.ts';
import { makeGray, thumbnail, type Pixels } from './thumbnail.ts';

const REPO = 'Gabriel/diffu-htr-page-prep';
const REVISION = '66b411ae7aacdb28b6ac6057605c2a51c933533e';

export const FINDER_NETWORKS = ['gutter', 'orientation'] as const;
export type FinderNetwork = (typeof FINDER_NETWORKS)[number];

/** The weights of a network: what the file is called in its graph, and where it is published. */
export const finderWeights = (network: FinderNetwork): { file: string; url: string } => ({
	file: `${network}.safetensors`,
	url: `https://huggingface.co/${REPO}/resolve/${REVISION}/${network}.safetensors`,
});

/** What a network is given, by the names in its graph. */
export type FinderFeeds = Readonly<
	Record<
		string,
		| { type: 'uint8'; data: Uint8Array; dims: readonly number[] }
		| { type: 'float32'; data: Float32Array; dims: readonly number[] }
	>
>;

/** Runs a network, wherever it was loaded: what it says, by the names in its graph. */
export type RunFinder = (
	network: FinderNetwork,
	feeds: FinderFeeds,
) => Promise<Readonly<Record<string, Float32Array>>>;

const SCAN = { width: 512, height: 384 };
const PAGE = { width: 512, height: 512 };

/** The part of a picture between two columns, from top to bottom. */
function between({ data, width, height }: Pixels, from: number, to: number): Pixels {
	const part = new Uint8ClampedArray((to - from) * height * 4);
	for (let row = 0; row < height; row++)
		part.set(
			data.subarray((row * width + from) * 4, (row * width + to) * 4),
			row * (to - from) * 4,
		);
	return { data: part, width: to - from, height };
}

/** What a scan shows. Its pixels are grey afterwards; what was transparent on it has to be white. */
export async function pagesOn(scan: Pixels, run: RunFinder): Promise<Finding> {
	makeGray(scan);
	const { width, height } = scan;
	const said = await run('gutter', {
		thumbnail: {
			type: 'uint8',
			data: thumbnail(scan, SCAN),
			dims: [1, 1, SCAN.height, SCAN.width],
		},
		shape: { type: 'float32', data: Float32Array.of(width / height), dims: [1] },
	});
	const opening = openingIn(said.kinds!, said.columns!);
	const fold = Math.round(opening.fold * width);
	const pages = isOpening(opening) ? [between(scan, 0, fold), between(scan, fold, width)] : [scan];
	const turns: Finding['turns'][number][] = [];
	for (const page of pages) {
		const data = thumbnail(page, PAGE);
		// oxlint-disable-next-line no-await-in-loop -- a network answers one ask at a time
		const { turns: likely } = await run('orientation', {
			thumbnail: { type: 'uint8', data, dims: [1, 1, PAGE.height, PAGE.width] },
		});
		turns.push(turnIn(likely!));
	}
	return { ...opening, turns };
}
