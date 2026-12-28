/** Amounts as they are written in the person's language. */
import { getLocale, t, type Locale, type TranslationKey } from '#lib/i18n.svelte.ts';

/** `1,4 GB`, `330 MB`. */
export function megabytes(amount: number, locale: Locale): string {
	const [value, unit] = amount >= 1000 ? [amount / 1000, 'GB'] : [amount, 'MB'];
	const digits = unit === 'GB' ? 1 : 0;
	return `${value.toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits })} ${unit}`;
}

/** What is said in one way of a single thing and in another of many: `lines`, of `lines.one` and `lines.many`. */
type Counted = {
	[Key in TranslationKey]: Key extends `${infer What}.one`
		? `${What}.many` extends TranslationKey
			? What
			: never
		: never;
}[TranslationKey];

/** What is said of so many: `1 line`, `5 lines`. */
export const amountOf = (
	what: Counted,
	n: number,
	values?: Readonly<Record<string, string>>,
): string =>
	t(`${what}.${n === 1 ? 'one' : 'many'}`, { ...values, n: n.toLocaleString(getLocale()) });

/** So many of a list are named, where there is room for them. */
const NAMED = 5;

/** `1, 2, 3, 4, 5 and 7 more`. */
export function listOf(names: readonly string[], most = NAMED): string {
	const named = names.slice(0, most);
	const rest = names.length - named.length;
	if (rest > 0) named.push(t('named.more', { n: rest.toLocaleString(getLocale()) }));
	return new Intl.ListFormat(getLocale()).format(named);
}

/** `5.4 %`, of a share from 0 to 1. What is too little to be written so is not nothing: `< 0.1 %`. */
export function percentOf(share: number): string {
	const isLess = share > 0 && share < 0.0005;
	const amount = isLess ? 0.1 : 100 * share;
	const digits = share === 0 ? 0 : 1;
	const said = amount.toLocaleString(getLocale(), {
		minimumFractionDigits: digits,
		maximumFractionDigits: digits,
	});
	return `${isLess ? '< ' : ''}${said} %`;
}

/** `3 of 5 lines`; all of them: `5 lines`. */
export const partOf = (what: 'lines' | 'pages', n: number, total: number): string =>
	n < total ? t(`${what}.some`, { n, total }) : amountOf(what, total);
