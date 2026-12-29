/**
 * What is on a page as plain data, for whoever cannot take the state's own objects. `$state.snapshot` gives the same, but
 * it has the browser copy the list of places of every word by itself, which takes ten times as long as all the rest.
 * Nothing changes such a list once it is made, nor what is in a frozen one, so that here both have the same.
 */
export function plain<T>(value: T): T {
	if (value === null || typeof value !== 'object' || ArrayBuffer.isView(value)) return value;
	if (Array.isArray(value))
		return (Object.isFrozen(value) ? Object.freeze([...value]) : value.map(plain)) as T;
	return Object.fromEntries(Object.entries(value).map(([key, each]) => [key, plain(each)])) as T;
}

/**
 * A list that nothing changes: whoever has something else for it puts another one in its place. The state then watches it
 * as one thing. It would else watch each thing in it from the moment that anybody looks at that, and let go of it only
 * with the window: for the words of a thousand pages that is hundreds of megabytes.
 */
export const frozen = <T>(list: readonly T[]): readonly T[] => Object.freeze(plain(list));
