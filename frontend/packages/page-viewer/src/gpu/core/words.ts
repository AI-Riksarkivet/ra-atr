/** A whole number below 2⁶⁴ as its low and high 32-bit words: how a time a shader reads is held, subtracted word by
 *  word before anything is a float (`time-offset.wgsl`). */
export function words(unit: number): [number, number] {
	const whole = Math.max(0, Math.floor(unit));
	return [whole % 4_294_967_296, Math.floor(whole / 4_294_967_296)];
}
