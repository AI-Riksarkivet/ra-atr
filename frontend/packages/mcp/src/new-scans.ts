/**
 * Tells a client that wants to know when a picture has come into the folders. The folders themselves say what came when,
 * so that nothing is kept here, and a client that was away hears of what came meanwhile.
 */
import { EventsExtension, type EventResult } from '@modelcontextprotocol/server/ext/events';
import * as z from 'zod/v4';
import { arrivalsIn, type Arrival } from './folders.ts';

/** A file has come once nobody has written to it for so long: a scanner takes its time. */
const STILL_MS = 2000;

const payloadSchema = z.object({
	source: z.string().describe('Its name, which read_page takes as its source'),
});

/** Before all that came at that time or later, and after all that came before. */
const placeAt = (at: number, name = ''): string => `${at}/${name}`;

const isAfter = (one: Arrival, other: Arrival): boolean =>
	one.at > other.at || (one.at === other.at && one.name > other.name);

/** What has come since the place `cursor`, and before the time `until`; at most `most` at once, the first of them first. */
export function cameSince(
	found: readonly Arrival[],
	cursor: string | null,
	until: number,
	most: number,
): EventResult<z.infer<typeof payloadSchema>> {
	const [, at, name] = /^([\d.]+)\/(.*)$/s.exec(cursor ?? '') ?? [];
	// A place that nobody has given out begins anew.
	if (at === undefined) return { events: [], cursor: placeAt(until), truncated: cursor !== null };
	const from = { at: Number(at), name: name! };
	const came = found
		.filter((one) => one.at < until && isAfter(one, from))
		.toSorted((one, other) => (isAfter(one, other) ? 1 : -1));
	const told = came.slice(0, most);
	const hasMore = came.length > told.length;
	const last = told.at(-1);
	return {
		events: told.map(({ name, at }) => ({
			eventId: placeAt(at, name),
			timestamp: new Date(at).toISOString(),
			data: { source: name },
		})),
		cursor: hasMore && last ? placeAt(last.at, last.name) : placeAt(until),
		hasMore,
	};
}

export function newScans(folders: readonly string[]): EventsExtension {
	const events = new EventsExtension();
	events.registerEvent('scan.added', {
		description: 'A picture has come into the user’s folders, or was written anew.',
		payloadSchema,
		check: async ({ maxEvents = 100 }, _, cursor) =>
			cameSince(await arrivalsIn(folders), cursor, Date.now() - STILL_MS, maxEvents),
	});
	return events;
}
