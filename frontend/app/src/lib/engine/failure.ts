/** Why an engine does not read: what the app knows of it, and what the program said. */
import { EndpointError, type EndpointProblem } from '@ra-atr/reading';
import { CUT_OFF, DEVICE_UNFIT, MEMORY_FULL, MODEL_BROKEN, tell, type Told } from '#lib/trouble.ts';

/** What the interface has words for: `trouble.` and this is their key. */
export type Trouble = EndpointProblem | 'graphics' | 'memory' | 'unfit' | 'broken' | 'network';

export interface Failure {
	/**
	 * What is wrong with the engine, which reads nothing more until it is started again. Unset where it is about the one
	 * page, as far as the app knows.
	 */
	trouble?: Trouble;
	/** In the program's own words, for whoever looks for the cause. */
	detail: string;
}

const TROUBLES: Readonly<Record<string, Trouble>> = {
	[MEMORY_FULL]: 'memory',
	[DEVICE_UNFIT]: 'unfit',
	[MODEL_BROKEN]: 'broken',
	// What WebAssembly throws where a program breaks off. It does not run on after that.
	RuntimeError: 'broken',
	[CUT_OFF]: 'network',
};

/** onnxruntime, where its own files did not arrive, with what each browser says of that. */
const NOT_LOADED =
	/no available backend found.*(NetworkError|Failed to fetch|Load failed|Importing a module script failed|loading dynamically imported module)/s;

export function failureOf(error: Error): Failure {
	const { name, message: detail } = error;
	if (error instanceof EndpointError) {
		const { problem, said } = error;
		// A server that says itself what it has against the page may well read the next one.
		return problem === 'answer' && said ? { detail } : { trouble: problem, detail };
	}
	const trouble = NOT_LOADED.test(detail) ? 'network' : TROUBLES[name];
	return trouble ? { trouble, detail } : { detail };
}

/**
 * What a worker that reads line by line tells the page of an error beside that the line has failed: that no other line
 * can be read either. Null where it is about the one line, as far as the app knows.
 */
export const breakdownOf = (error: Error): { type: 'error'; payload: Told } | null =>
	failureOf(error).trouble ? { type: 'error', payload: tell(error) } : null;
