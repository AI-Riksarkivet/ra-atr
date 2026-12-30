/** The years that a volume is from, out of what its archive or library writes about its time. */
import { holds, isOpen, type Range } from '#lib/ui/range-filter/range.ts';

/** `1874`, and `1800-tal`, `1800-talet` or `1800s` for a whole century. */
const YEAR = /(?<!\d)(1\d{3}|20[0-2]\d)(?!\d)(-tal|s\b)?/g;

/** The first and the last of them; null where no year is written: `1718--1730`, `1800-tal`, `[ca 1650]`. */
export function yearsOf({ date }: { date?: string | undefined }): [number, number] | null {
	const spans = [...(date ?? '').matchAll(YEAR)].map(([, year, isMany]) => {
		const first = Number(year);
		if (!isMany) return [first, first];
		return [first, first + (first % 100 === 0 ? 99 : 9)];
	});
	if (spans.length === 0) return null;
	return [Math.min(...spans.map(([a]) => a!)), Math.max(...spans.map(([, b]) => b!))];
}

/** Whether a volume has something from these years. One that does not say when it is from is in the open range alone. */
export function isFrom(volume: { date?: string | undefined }, asked: Range): boolean {
	if (isOpen(asked)) return true;
	const years = yearsOf(volume);
	if (!years) return false;
	const [first, last] = years;
	return (
		holds({ from: null, to: asked.to ?? Infinity }, first) && last >= (asked.from ?? -Infinity)
	);
}

/** Every year that each volume has something from: how many volumes there are of each year. */
export const eachYear = (volumes: readonly { date?: string | undefined }[]): number[] =>
	volumes.flatMap((volume) => {
		const [first, last] = yearsOf(volume) ?? [1, 0];
		return Array.from({ length: last - first + 1 }, (_, i) => first + i);
	});
