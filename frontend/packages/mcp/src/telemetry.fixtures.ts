/** For tests: keeps what would be told to a collector. */
import { context, SpanStatusCode, trace } from '@opentelemetry/api';
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks';
import {
	InMemorySpanExporter,
	SimpleSpanProcessor,
	TracerProvider,
} from '@opentelemetry/sdk-trace';

const exporter = new InMemorySpanExporter();

/** From now on in this file. */
export function keepSpans(): void {
	context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable());
	trace.setGlobalTracerProvider(
		new TracerProvider({ spanProcessors: [new SimpleSpanProcessor({ exporter })] }),
	);
}

/** What has been told since the last time: what each part belonged to, how it ended, and what else was said of it. */
export function toldSpans() {
	const spans = exporter.getFinishedSpans();
	const nameOf = (id: string | undefined) =>
		spans.find((span) => span.spanContext().spanId === id)?.name;
	const told = spans.map(({ name, parentSpanContext, status, attributes, events }) => ({
		name,
		of: nameOf(parentSpanContext?.spanId),
		hasFailed: status.code === SpanStatusCode.ERROR,
		wrong: status.message,
		attributes,
		events,
	}));
	exporter.reset();
	return told;
}
