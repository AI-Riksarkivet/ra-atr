/**
 * The id of a library's volume, from the address of its manifest: it stands in the app's own addresses, where the whole
 * one would be long and unreadable. The same address gives the same id at every visit.
 */
export function libraryId(address: string): string {
	// FNV-1a over 64 bits: no secret, only short and the same each time.
	let hash = 0xcbf29ce484222325n;
	for (const byte of new TextEncoder().encode(address))
		hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * 0x100000001b3n);
	return `iiif-${hash.toString(36)}`;
}
