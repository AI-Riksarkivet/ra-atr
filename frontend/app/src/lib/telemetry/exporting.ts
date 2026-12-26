/**
 * What the app notes, sent to a collector as OpenTelemetry. Loaded only where somebody has asked for it: nobody else needs
 * its 67 kB.
 *
 * It sends no metrics. A visit is too short to count anything over: the collector counts and measures what comes from all
 * of them (telemetry/collector.yaml).
 */
import { ROOT_CONTEXT, SeverityNumber, SpanStatusCode, trace } from '@opentelemetry/api';
import { ExportResultCode, type ExportResult } from '@opentelemetry/core';
import { OTLPLogExporter } from '@opentelemetry/exporter-logs-otlp-http';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { resourceFromAttributes, type DetectedResourceAttributes } from '@opentelemetry/resources';
import { BatchLogRecordProcessor, LoggerProvider } from '@opentelemetry/sdk-logs';
import { BatchSpanProcessor, TracerProvider } from '@opentelemetry/sdk-trace';
import type { Level, Note } from '#lib/log/note.ts';
import { VERSION } from '#lib/version.ts';
import { Restraint, signalsOf } from './signals.ts';

const SEVERITY: Readonly<Record<Level, SeverityNumber>> = {
	info: SeverityNumber.INFO,
	warning: SeverityNumber.WARN,
	error: SeverityNumber.ERROR,
};

export interface Exporting {
	tell(note: Note): void;
	/** From now on nothing is sent any more, nor is what still waits. */
	stop(): void;
}

/** Begin to send to `endpoint`. `about`: where the app runs, which is said once with all that is sent. */
export function startExporting(endpoint: string, about: DetectedResourceAttributes): Exporting {
	let isOver = false;
	const untilOver = <Item>(exporter: Exporter<Item>) => ({
		export: (items: Item[], done: (result: ExportResult) => void) =>
			isOver ? done({ code: ExportResultCode.SUCCESS }) : exporter.export(items, done),
		forceFlush: () => exporter.forceFlush(),
		shutdown: () => exporter.shutdown(),
	});

	const resource = resourceFromAttributes(about);
	const spans = new TracerProvider({
		resource,
		spanProcessors: [
			new BatchSpanProcessor({
				exporter: untilOver(new OTLPTraceExporter({ url: `${endpoint}/v1/traces` })),
			}),
		],
	});
	const records = new LoggerProvider({
		resource,
		processors: [
			new BatchLogRecordProcessor({
				exporter: untilOver(new OTLPLogExporter({ url: `${endpoint}/v1/logs` })),
			}),
		],
	});
	const tracer = spans.getTracer('ra-atr', VERSION);
	const logger = records.getLogger('ra-atr', VERSION);
	/** Says what belongs together. It is kept nowhere: the next visit has another. */
	const visit = { 'session.id': newId() };
	const restraint = new Restraint();

	return {
		tell(note) {
			const leftOut = note.level === 'info' ? 0 : restraint.next(note.at);
			if (leftOut === null) return;
			const { span, happening } = signalsOf(note);
			const also = { ...visit, ...(leftOut > 0 && { 'ra_atr.left_out': leftOut }) };
			let context = ROOT_CONTEXT;
			if (span) {
				const { name, from, to, attributes, error } = span;
				const made = tracer.startSpan(
					name,
					{ startTime: from, attributes: { ...attributes, ...also } },
					ROOT_CONTEXT,
				);
				if (error) made.setStatus({ code: SpanStatusCode.ERROR, message: error });
				made.end(to);
				context = trace.setSpan(ROOT_CONTEXT, made);
			}
			if (!happening) return;
			logger.emit({
				eventName: happening.name,
				timestamp: happening.at,
				severityNumber: SEVERITY[happening.level],
				severityText: SeverityNumber[SEVERITY[happening.level]],
				body: happening.what,
				attributes: { ...happening.attributes, ...also },
				context,
			});
		},
		stop() {
			isOver = true;
			void spans.shutdown();
			void records.shutdown();
		},
	};
}

interface Exporter<Item> {
	export(items: Item[], done: (result: ExportResult) => void): void;
	forceFlush(): Promise<void>;
	shutdown(): Promise<void>;
}

/** `crypto.randomUUID` is there on secure pages only. */
const newId = (): string =>
	Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
		byte.toString(16).padStart(2, '0'),
	).join('');
