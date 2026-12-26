/**
 * Sends what the server does to an OpenTelemetry collector: each call as a trace, and how often and how long the tools are
 * used as metrics. Loaded only where whoever runs it has asked for that. Where to, and what else to say with it, stands in
 * OpenTelemetry's own variables, which its exporters read by themselves.
 */
import {
	context,
	diag,
	DiagConsoleLogger,
	DiagLogLevel,
	metrics,
	propagation,
	trace,
} from '@opentelemetry/api';
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks';
import { W3CTraceContextPropagator } from '@opentelemetry/core';
import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-http';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import {
	detectResources,
	resourceAttributesEnvDetector,
	resourceFromAttributes,
	serviceInstanceIdDetector,
	serviceNameEnvDetector,
} from '@opentelemetry/resources';
import { MeterProvider, PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics';
import { BatchSpanProcessor, TracerProvider } from '@opentelemetry/sdk-trace';
import about from '../package.json' with { type: 'json' };

/** So long the server waits at its end for a collector that does not answer. */
const PATIENCE_MS = 2000;

/** Begins to send. What it returns sends the rest: whoever ends the server waits for it. */
export function startExporting(): () => Promise<void> {
	// What cannot be sent is said in the server's log, and nothing else comes of it.
	diag.setLogger(new DiagConsoleLogger(), DiagLogLevel.WARN);

	const resource = resourceFromAttributes({
		'service.name': 'ra-atr-mcp',
		'service.version': about.version,
	}).merge(
		detectResources({
			detectors: [
				// Several servers of the same name count for themselves.
				serviceInstanceIdDetector,
				resourceAttributesEnvDetector,
				serviceNameEnvDetector,
			],
		}),
	);
	const spans = new TracerProvider({
		resource,
		spanProcessors: [new BatchSpanProcessor({ exporter: new OTLPTraceExporter() })],
	});
	const numbers = new MeterProvider({
		resource,
		readers: [new PeriodicExportingMetricReader({ exporter: new OTLPMetricExporter() })],
	});

	// What belongs to a call is found by it, also where the client has begun to trace it.
	context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable());
	propagation.setGlobalPropagator(new W3CTraceContextPropagator());
	trace.setGlobalTracerProvider(spans);
	metrics.setGlobalMeterProvider(numbers);

	return async () => {
		const sent = Promise.allSettled([spans.shutdown(), numbers.shutdown()]);
		await Promise.race([sent, Bun.sleep(PATIENCE_MS)]);
	};
}
