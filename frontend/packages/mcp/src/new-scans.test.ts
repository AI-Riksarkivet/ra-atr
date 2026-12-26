import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { McpServer } from '@modelcontextprotocol/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as z from 'zod/v4';
import { starterOf } from './client.fixtures.ts';
import { cameSince, newScans } from './new-scans.ts';

const found = [
	{ name: 'b.jpg', at: 2000.5 },
	{ name: 'c.jpg', at: 2000.5 },
	{ name: '1688/a.jpg', at: 1000 },
	{ name: 'd.jpg', at: 3000 },
];
/** What a client hears that begins at `from` and asks at each of the times, a few at a time. */
function heard(from: number, times: number[], most = 10): string[][] {
	let { cursor } = cameSince(found, null, from, most);
	return times.map((until) => {
		const said: string[] = [];
		for (;;) {
			const result = cameSince(found, cursor, until, most);
			expect(result.events.length).toBeLessThanOrEqual(most);
			said.push(...result.events.map(({ data }) => data.source));
			cursor = result.cursor;
			if (!result.hasMore) return said;
		}
	});
}

describe('what has come into the folders', () => {
	it('is told from the moment that somebody asks for it', () => {
		expect(cameSince(found, null, 9000, 10)).toEqual({
			events: [],
			cursor: '9000/',
			truncated: false,
		});
		expect(heard(0, [9000])).toEqual([['1688/a.jpg', 'b.jpg', 'c.jpg', 'd.jpg']]);
		expect(heard(1500, [9000])).toEqual([['b.jpg', 'c.jpg', 'd.jpg']]);
	});

	it.each([1, 2, 3, 10])('is told once and in its order, %i at a time', (most) => {
		// Also what came at the very time that was asked for before.
		expect(heard(0, [1000, 2000.5, 2500, 3000, 3000.1, 9000], most)).toEqual([
			[],
			['1688/a.jpg'],
			['b.jpg', 'c.jpg'],
			[],
			['d.jpg'],
			[],
		]);
	});

	it('is known again, and says when it came', () => {
		const { events } = cameSince(found, '900/', 1500, 10);
		expect(events).toEqual([
			{
				eventId: '1000/1688/a.jpg',
				timestamp: '1970-01-01T00:00:01.000Z',
				data: { source: '1688/a.jpg' },
			},
		]);
	});

	it.each(['', 'yesterday', '/x', 'x/1'])(
		'begins anew at a place that nobody has given out: %j',
		(cursor) => {
			expect(cameSince(found, cursor, 9000, 10)).toEqual({
				events: [],
				cursor: '9000/',
				truncated: true,
			});
		},
	);
});

describe('a client that asks', () => {
	afterEach(() => vi.useRealTimers());

	it('hears of a picture once nobody writes to it any more', async () => {
		const folder = await mkdtemp(join(tmpdir(), 'ra-atr-mcp-'));
		const extensions = [newScans([folder])];
		const client = await starterOf(
			() => new McpServer({ name: 'test', version: '1' }, { extensions }),
			'auto',
		);
		const told = z.object({
			cursor: z.string(),
			events: z.array(z.object({ name: z.string(), data: z.unknown() })),
		});
		const poll = (cursor: string | null) => {
			const params = { name: 'scan.added', arguments: {}, cursor };
			return client.request({ method: 'events/poll', params }, told);
		};
		const { cursor } = await poll(null);
		await writeFile(join(folder, 'new.jpg'), '');
		expect((await poll(cursor)).events).toEqual([]);
		vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 2500 });
		expect((await poll(cursor)).events).toEqual([
			expect.objectContaining({ name: 'scan.added', data: { source: 'new.jpg' } }),
		]);
		await rm(folder, { recursive: true });
	});
});
