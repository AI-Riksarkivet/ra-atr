/** One of several that can be chosen together. */
export interface Choice<Value extends string = string> {
	readonly value: Value;
	readonly name: string;
	/** How many there are of it. One that there is none of cannot be chosen. */
	readonly count?: number;
}

/** So many are named on a button. */
const NAMED = 3;

/** `Person, Place, Date`, and `Person, Place +2` where there are more. */
export const inShort = (names: readonly string[]): string =>
	names.length <= NAMED
		? names.join(', ')
		: `${names.slice(0, NAMED - 1).join(', ')} +${names.length - NAMED + 1}`;
