/**
 * What was kept or sent, made out of a value that may be anything: each of these gives the value back as what it should
 * be, or throws where it is something else.
 */

/** Gives the value back without what is not known here, and throws where it is something else. */
export type As<T> = (value: unknown) => T;

export const refuse = (): never => {
	throw new TypeError('This is not what was saved.');
};

export const when =
	<T>(is: (value: unknown) => boolean): As<T> =>
	(value) =>
		is(value) ? (value as T) : refuse();

export const text = when<string>((value) => typeof value === 'string');
export const flag = when<boolean>((value) => typeof value === 'boolean');
export const number = when<number>(Number.isFinite);
export const count = when<number>((value) => Number.isInteger(value) && (value as number) >= 0);

export const one = <const T>(...of: readonly T[]): As<T> =>
	when((value) => (of as readonly unknown[]).includes(value));
export const list =
	<T>(of: As<T>): As<T[]> =>
	(value) =>
		Array.isArray(value) ? value.map((each) => of(each)) : refuse();
export const maybe =
	<T>(of: As<T>): As<T | undefined> =>
	(value) =>
		value === undefined ? undefined : of(value);

/** An object with these fields, and without any others that the value may have. */
export function shape<T>(fields: { readonly [Key in keyof T]-?: As<T[Key]> }): As<T> {
	const rules = Object.entries(fields) as [string, As<unknown>][];
	return (value) => {
		if (typeof value !== 'object' || value === null) return refuse();
		const own = rules.map(([key, of]) => [key, of(Reflect.get(value, key))] as const);
		return Object.fromEntries(own.filter(([, field]) => field !== undefined)) as T;
	};
}
