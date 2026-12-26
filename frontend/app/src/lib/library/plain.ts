/**
 * What is on a page as plain data, for whoever cannot take the state's own objects. `$state.snapshot` gives the same, but
 * it has the browser copy the list of places of every word by itself, which takes ten times as long as all the rest.
 * Nothing changes such a list once it is made, so that here both have the same one.
 */
export function plain<T>(value: T): T {
	if (value === null || typeof value !== 'object' || ArrayBuffer.isView(value)) return value;
	if (Array.isArray(value)) return value.map(plain) as T;
	return Object.fromEntries(Object.entries(value).map(([key, each]) => [key, plain(each)])) as T;
}
