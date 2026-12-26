/**
 * What a browser lets a page ask of servers on the person's own computer and in their network. Those that know of Local
 * Network Access ask the person first where the page came from elsewhere. With their leave it may ask a server on plain
 * `http` too, which a page that came over `https` may otherwise not. Inside another page it may not, unless that one
 * passes the right on. https://developer.mozilla.org/en-US/docs/Web/Security/Defenses/Local_network_access
 */

/** Why the browser lets no request through. */
export type Bar =
	/** The page came over `https` and the server is on `http`. */
	| 'insecure'
	/** The app is shown inside another page, which does not pass the right on. */
	| 'framed'
	/** The person said no, or whoever looks after the browser. */
	| 'barred';

const THIS_COMPUTER = /^(localhost|.+\.localhost|127(\.\d+){3}|\[::1\])$/;
/** Addresses and names that there are only in a network of one's own. */
const PRIVATE = /^((10|172\.(1[6-9]|2\d|3[01])|192\.168|169\.254)\.[\d.]+|\[f[cde].*\]|.+\.local)$/;

/** Null for what is no address. */
const urlOf = (address: string): URL | null => URL.parse(address, globalThis.location?.href);

/** Whether the page may otherwise not ask it at all. */
const isMixed = (url: URL): boolean =>
	globalThis.location?.protocol === 'https:' && url.protocol === 'http:';

/** Which leave a request to this server takes; null where that cannot be told from its address, and mostly takes none. */
function leaveFor(url: URL): 'loopback-network' | 'local-network' | null {
	if (THIS_COMPUTER.test(url.hostname)) return 'loopback-network';
	return PRIVATE.test(url.hostname) || isMixed(url) ? 'local-network' : null;
}

/** Null in a browser that knows no such leave. */
async function stateOf(leave: string): Promise<PermissionState | null> {
	// The older name is that of both.
	for (const name of [leave, 'local-network-access'] as PermissionName[]) {
		try {
			return (await navigator.permissions.query({ name })).state;
		} catch {
			// Not known by this name.
		}
	}
	return null;
}

/**
 * What a request to this server takes beside the usual: that a name stands for a server in one's own network, which the
 * browser cannot see from it as it does from a number.
 */
export function besides(address: string): RequestInit & { targetAddressSpace?: 'local' } {
	const url = urlOf(address);
	if (!url || !isMixed(url) || THIS_COMPUTER.test(url.hostname) || PRIVATE.test(url.hostname))
		return {};
	return 'targetAddressSpace' in Request.prototype ? { targetAddressSpace: 'local' } : {};
}

/** What the browser has against a request that did not get through; null where it is not the browser, or it does not say. */
export async function barTo(address: string): Promise<Bar | null> {
	const url = urlOf(address);
	const leave = url && leaveFor(url);
	if (!leave) return null;
	const state = await stateOf(leave);
	if (state === null) return isMixed(url) && leave === 'local-network' ? 'insecure' : null;
	// A page that came over `http` is given no leave, and may need none.
	if (state !== 'denied' || !isSecureContext) return null;
	return globalThis.parent === globalThis.self ? 'barred' : 'framed';
}

/** Whether the browser will ask the person before it lets a request through to this server, as far as that can be told. */
export async function asksFirst(address: string): Promise<boolean> {
	const url = urlOf(address);
	const leave = url && leaveFor(url);
	if (!leave || THIS_COMPUTER.test(globalThis.location?.hostname ?? 'localhost')) return false;
	return (await stateOf(leave)) === 'prompt';
}

/** How long the person has for the browser's question, in milliseconds. */
const THINKING = 60_000;

/**
 * Have the browser put its question to the person now, with a request of no other use: a server does not wait for its
 * answer as long as a person may think. Null when the server can be asked; else what is in the way.
 */
export async function askLeave(address: string): Promise<Bar | 'unreachable' | null> {
	const signal = AbortSignal.timeout(THINKING);
	try {
		await fetch(address, { method: 'HEAD', mode: 'no-cors', signal, ...besides(address) });
		return null;
	} catch {
		// Without an answer it would ask at the next request too, and after a few of them not any more.
		return (await asksFirst(address)) ? 'unreachable' : barTo(address);
	}
}
