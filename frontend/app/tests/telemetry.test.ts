// @vitest-environment node
/**
 * Sends a visit through all that telemetry/compose.yaml starts, with the app's own code, and asks every query of
 * telemetry/dashboard.json for it. A name that is changed in one place alone (the app, the web server, the collector or
 * the dashboard) would leave a panel empty without a word.
 *
 * `make telemetry-check` starts what it needs and runs it.
 */
import { readFileSync } from 'node:fs';
import { beforeAll, describe, test } from 'vitest';
import type { Note } from '#lib/log/note.ts';
import { startExporting } from '#lib/telemetry/exporting.ts';

const APP = process.env.APP ?? 'http://localhost:8080';
const GRAFANA = process.env.GRAFANA ?? 'http://localhost:3000';
/** What this run sends is told from all else by where it says that it runs. */
const HERE = `check-${Date.now()}`;

/** Grafana and its stores take half a minute to start, and the collector measures every fifteen seconds. */
const PATIENTLY = { timeout: 90_000, interval: 3000 };
/** As far apart as the dashboard's bars are. */
const EVERY = 5 * 60_000;

interface Query {
	refId: string;
	expr: string;
	datasource: { type: 'loki' | 'prometheus' };
}
const { panels } = JSON.parse(readFileSync('../../telemetry/dashboard.json', 'utf8')) as {
	panels: { title: string; targets: Query[] }[];
};
const queries = panels.flatMap(({ title, targets }) =>
	targets.map((query) => ({ title, query, refId: query.refId })),
);

beforeAll(async () => {
	const { endpoint } = (await (await fetch(`${APP}/telemetry.json`)).json()) as {
		endpoint: string;
	};
	const exporting = startExporting(APP + endpoint, {
		'service.name': 'ra-atr',
		'deployment.environment.name': HERE,
	});
	for (const note of visit()) exporting.tell(note);
});

function visit(): Note[] {
	const at = Date.now();
	const read = { engine: 'Swemotron-HTR', on: 'card', of: 'page' };
	return [
		{ at, level: 'info', name: 'app.open', what: 'The app was opened' },
		{
			at,
			level: 'info',
			name: 'engine.start',
			what: 'A model was started',
			facts: { engine: 'Swemotron-HTR', on: 'card' },
			took: 7000,
		},
		{
			at,
			level: 'info',
			name: 'page.read',
			what: 'A page was read',
			facts: { ...read, outcome: 'read', lines: 33 },
			took: 4000,
		},
		{
			at,
			level: 'warning',
			name: 'page.read',
			what: 'A page could not be read',
			facts: { ...read, outcome: 'failed', trouble: 'memory' },
			took: 1000,
			fault: { type: 'Error', message: 'out of memory' },
		},
		{
			at,
			level: 'error',
			name: 'app.fault',
			what: 'Something went wrong that the app did not expect',
			fault: { type: 'TypeError', message: 'x is not a function' },
		},
	];
}

describe.concurrent('every panel of the dashboard has an answer', () => {
	test.for(queries)('$title ($refId)', { timeout: 100_000 }, async ({ query }, { expect }) => {
		const last = async () => (await ask(query)).map(({ data }) => data.values.at(-1)).flat();
		await expect.poll(last, PATIENTLY).toContainEqual(expect.toSatisfy((value) => value));
	});

	test('the log says what the errors were', { timeout: 100_000 }, async ({ expect }) => {
		const { query } = queries.find(({ title }) => title === 'The latest problems')!;
		const lines = async () => JSON.stringify(await ask(query));
		await expect.poll(lines, PATIENTLY).toContain('TypeError: x is not a function');
		await expect.poll(lines, PATIENTLY).toContain('Swemotron-HTR · Error: out of memory');
	});
});

interface Frame {
	data: { values: unknown[][] };
}

/** Asked as Grafana's own page does, which fills in the times itself but leaves the dashboard's variables to the page. */
async function ask({ expr, datasource, ...query }: Query): Promise<Frame[]> {
	const now = Date.now();
	const answer = await fetch(`${GRAFANA}/api/ds/query`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({
			from: `${now - 2 * EVERY}`,
			// A chart gets what has just happened at the end of its five minutes.
			to: `${now + EVERY}`,
			queries: [
				{
					...query,
					expr: expr.replaceAll('$environment', HERE),
					datasource: { uid: datasource.type },
					intervalMs: EVERY,
					maxDataPoints: 100,
				},
			],
		}),
	});
	const { results } = (await answer.json()) as { results: Record<string, { frames?: Frame[] }> };
	return Object.values(results).flatMap((result) => result.frames ?? []);
}
