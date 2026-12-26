/**
 * Bytes as base64 text, and back. Browsers from before 2025 have nothing quick for it, and what they do instead takes
 * many times as long and holds the window up.
 */

export function toBase64(bytes: Uint8Array): string {
	const quick = bytes.toBase64?.();
	if (quick !== undefined) return quick;
	let text = '';
	// In parts: a call takes a limited number of arguments.
	for (let i = 0; i < bytes.length; i += 0x8000)
		text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
	return btoa(text);
}

export function fromBase64(text: string): Uint8Array<ArrayBuffer> {
	const quick = Uint8Array.fromBase64?.(text);
	if (quick !== undefined) return quick;
	const letters = atob(text);
	const bytes = new Uint8Array(letters.length);
	for (let i = 0; i < bytes.length; i++) bytes[i] = letters.charCodeAt(i);
	return bytes;
}
