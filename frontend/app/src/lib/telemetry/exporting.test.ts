import { SpanStatusCode } from '@opentelemetry/api';
import type { ReadableLogRecord } from '@opentelemetry/sdk-logs';
import type { ReadableSpan } from '@opentelemetry/sdk-trace';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Note } from '#lib/log/note.ts';

type Sent = { url: string; items: (ReadableSpan & ReadableLogRecord)[] };
const { sent, closed, Exporter } = vi.hoisted(() => {
	const sent: Sent[] = [];
	const closed: string[] = [];
	return {
		sent,
		closed,
		Exporter: class {
			url: string;
			constructor({ url }: { url: string }) {
				this.url = url;
			}
			export(items: Sent['items'], done: (result: { code: number }) => void) {
				sent.push({ url: this.url, items });
				done({ code: 0 });
			}
			async forceFlush() {}
			async shutdown() {
				closed.push(this.url);
			}
		},
	};
});
vi.mock('@opentelemetry/exporter-trace-otlp-http', () => ({ OTLPTraceExporter: Exporter }));
vi.mock('@opentelemetry/exporter-logs-otlp-http', () => ({ OTLPLogExporter: Exporter }));
const { startExporting } = await import('./exporting.ts');

const at = Date.UTC(2026, 11, 25);
const read: Note = {
	at,
	level: 'info',
	name: 'page.read',
	what: 'A page was read',
	facts: { engine: 'Nemotron', of: 'page' },
	took: 2900,
};
const failed: Note = {
	...read,
	level: 'warning',
	fault: { type: 'EndpointError', message: 'busy' },
};
const opened: Note = { at, level: 'info', name: 'app.open', what: 'The app was opened' };

beforeEach(() => {
	sent.length = 0;
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});
afterEach(() => void vi.useRealTimers());

/** What has been sent after some seconds, by the end of its address. */
async function arrived(): Promise<Record<string, Sent['items']>> {
	await vi.advanceTimersByTimeAsync(10_000);
	return Object.fromEntries(sent.map(({ url, items }) => [url, items]));
}
const TRACES = 'https://site.example/otlp/v1/traces';
const LOGS = 'https://site.example/otlp/v1/logs';
const begin = () =>
	startExporting('https://site.example/otlp', {
		'service.name': 'ra-atr',
		'ra_atr.gpu.vendor': Promise.resolve('nvidia'),
	});

it('work is sent as a span with its own times, and what happened as an event', async () => {
	const { tell } = begin();
	tell(read);
	tell(opened);
	const { [TRACES]: spans, [LOGS]: records } = await arrived();
	expect(spans).toHaveLength(1);
	const [span] = spans;
	expect(span).toMatchObject({
		name: 'read page',
		startTime: [(at - 2900 - ((at - 2900) % 1000)) / 1000, 100_000_000],
		duration: [2, 900_000_000],
		status: { code: SpanStatusCode.UNSET },
		attributes: { 'ra_atr.engine': 'Nemotron', 'ra_atr.read.of': 'page' },
	});
	expect(span.parentSpanContext).toBeUndefined();
	expect(records).toHaveLength(1);
	expect(records[0]).toMatchObject({
		eventName: 'ra_atr.app.open',
		body: 'The app was opened',
		hrTime: [at / 1000, 0],
		severityNumber: 9,
		severityText: 'INFO',
	});
	// Both say where they come from, also what was only known later.
	for (const { resource } of [span, records[0]])
		expect(resource.attributes).toMatchObject({
			'service.name': 'ra-atr',
			'ra_atr.gpu.vendor': 'nvidia',
		});
});

it('what went wrong with it is told within the span', async () => {
	begin().tell(failed);
	const {
		[TRACES]: [span],
		[LOGS]: [record],
	} = await arrived();
	expect(span.status).toEqual({ code: SpanStatusCode.ERROR, message: 'EndpointError' });
	expect(record).toMatchObject({
		eventName: 'ra_atr.page.read',
		severityText: 'WARN',
		attributes: { 'exception.type': 'EndpointError', 'exception.message': 'busy' },
	});
	expect(record.spanContext?.spanId).toBe(span.spanContext().spanId);
});

it('all of one visit has the same number, and the next visit another', async () => {
	const { tell } = begin();
	tell(read);
	tell(opened);
	begin().tell(opened);
	await arrived();
	const visits = sent.flatMap(({ items }) => items.map((item) => item.attributes['session.id']));
	expect(visits).toHaveLength(3);
	expect(new Set(visits).size).toBe(2);
	expect(visits[0]).toMatch(/^[0-9a-f]{32}$/);
});

it('trouble without end is told of so often, and all that went well in between', async () => {
	const { tell } = begin();
	for (let i = 0; i < 30; i++) tell({ ...failed, took: undefined });
	for (let i = 0; i < 30; i++) tell(opened);
	tell({ ...failed, took: undefined, at: at + 60_000 });
	const { [LOGS]: records } = await arrived();
	const names = records.map(({ eventName }) => eventName);
	expect(names.filter((name) => name === 'ra_atr.page.read')).toHaveLength(21);
	expect(names.filter((name) => name === 'ra_atr.app.open')).toHaveLength(30);
	const leftOut = records.filter(({ attributes }) => 'ra_atr.left_out' in attributes);
	expect(leftOut.map(({ attributes }) => attributes['ra_atr.left_out'])).toEqual([10]);
});

it('nothing is sent any more after the end, nor what waited for it', async () => {
	const { tell, stop } = begin();
	tell(read);
	tell(failed);
	stop();
	expect(await arrived()).toEqual({});
	expect(closed).toEqual([TRACES, LOGS]);
});
