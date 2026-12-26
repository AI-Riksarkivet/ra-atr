/**
 * What whoever runs the server can be told of a call: the parts of its work, how long each took and how it ended. The MCP
 * library tells of the calls themselves. All of it goes nowhere unless they ask for it (exporting.ts).
 *
 * What was asked for and what was read stay here, and so do names of files, codes of volumes and addresses:
 * docs/getting-started/telemetry.md says what is told.
 */
import { SpanStatusCode, trace, type Attributes } from '@opentelemetry/api';
import { ArchiveError, EndpointError } from '@ra-atr/reading';
import about from '../package.json' with { type: 'json' };
import { Refusal } from './refusal.ts';

const tracer = trace.getTracer('ra-atr-mcp', about.version);

/** How work ended that did not come to its end, and what was wrong where something was. */
function endOf(error: unknown): { outcome: string; wrong?: string } {
	// That there is no such volume is an answer, and no failure.
	if (error instanceof Refusal) return { outcome: 'none' };
	if (error instanceof ArchiveError && ['none', 'unknown'].includes(error.problem))
		return { outcome: 'none' };
	if (error instanceof ArchiveError || error instanceof EndpointError)
		return { outcome: 'failed', wrong: error.problem };
	const kind = error instanceof Error ? error.name : 'unknown';
	return kind === 'AbortError' ? { outcome: 'stopped' } : { outcome: 'failed', wrong: kind };
}

interface Told<Result> {
	/** What is known of it before it begins. */
	known?: Attributes;
	/** What came of it. */
	came?: (result: Result) => Attributes;
}

/** Does a part of a call's work. */
export const timed = <Result>(
	name: string,
	work: () => Promise<Result>,
	{ known = {}, came = () => ({}) }: Told<Result> = {},
): Promise<Result> =>
	tracer.startActiveSpan(name, { attributes: known }, async (span) => {
		try {
			const result = await work();
			span.setAttributes(came(result));
			return result;
		} catch (error) {
			const { outcome, wrong } = endOf(error);
			span.setAttribute('ra_atr.outcome', outcome);
			if (wrong) {
				span.setAttribute('error.type', wrong);
				span.setStatus({ code: SpanStatusCode.ERROR, message: wrong });
			}
			throw error;
		} finally {
			span.end();
		}
	});
