/** A colour as it is written, `#rrggbb`, and as a person picks it. */

/** Hue from 0 to 360, saturation and brightness from 0 to 100. */
export type Hsv = readonly [hue: number, saturation: number, brightness: number];

const channelsOf = (hex: string): [number, number, number] =>
	[1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255) as [
		number,
		number,
		number,
	];

export function hsvOf(hex: string): Hsv {
	const [r, g, b] = channelsOf(hex);
	const most = Math.max(r, g, b);
	const span = most - Math.min(r, g, b);
	const sixth =
		span === 0
			? 0
			: most === r
				? ((g - b) / span + 6) % 6
				: most === g
					? (b - r) / span + 2
					: (r - g) / span + 4;
	return [sixth * 60, most === 0 ? 0 : (100 * span) / most, 100 * most];
}

export function hexOf([hue, saturation, brightness]: Hsv): string {
	const value = brightness / 100;
	const channel = (n: number): string => {
		const k = (n + hue / 60) % 6;
		const share = value - value * (saturation / 100) * Math.max(0, Math.min(k, 4 - k, 1));
		return Math.round(share * 255)
			.toString(16)
			.padStart(2, '0');
	};
	return `#${channel(5)}${channel(3)}${channel(1)}`;
}

/** What a person wrote, with or without `#`, in three digits or six; null where that is no colour. */
export function readHex(written: string): string | null {
	const digits = written.trim().replace(/^#/, '').toLowerCase();
	if (/^[\da-f]{3}$/.test(digits)) return `#${Array.from(digits, (d) => d + d).join('')}`;
	return /^[\da-f]{6}$/.test(digits) ? `#${digits}` : null;
}

/** Black reads better on a colour of more than this relative luminance than white (WCAG 2.2). */
const HALF_WAY = 0.179;

/** What is seen best on the colour: black or white. */
export function inkOn(hex: string): string {
	const [r, g, b] = channelsOf(hex).map((share) => share ** 2.2) as [number, number, number];
	return 0.2126 * r + 0.7152 * g + 0.0722 * b > HALF_WAY ? '#000000' : '#ffffff';
}
