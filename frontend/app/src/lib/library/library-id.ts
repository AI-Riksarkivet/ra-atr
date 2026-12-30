import { manifestIn } from '@ra-atr/reading';

/**
 * The id of a library's volume, from the address of its manifest, which would be long and unreadable. The same address
 * gives the same id at every visit.
 */
export function libraryId(address: string): string {
	// FNV-1a over 64 bits: no secret, only short and the same each time.
	let hash = 0xcbf29ce484222325n;
	for (const byte of new TextEncoder().encode(address))
		hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * 0x100000001b3n);
	return `iiif-${hash.toString(36)}`;
}

/**
 * The address of the volume's manifest in a link, which anybody can have written: taken only as the app itself writes it,
 * over https, for the volume that the link names, and with nothing in it that would lead elsewhere than it seems to.
 */
export function linkedManifest(volumeId: string, address: string): string | null {
	if (manifestIn(address) !== address || libraryId(address) !== volumeId) return null;
	const { username, password } = new URL(address);
	return username || password ? null : address;
}
