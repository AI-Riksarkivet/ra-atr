/**
 * MCP over HTTP. Every request stands for itself, so that any number of these servers can stand beside each other. What
 * is kept between two is which readers are open (`open-readers.ts`): where there are several servers, a model cannot
 * have anything shown in one.
 */
import {
	createMcpHandler,
	hostHeaderValidationResponse,
	localhostAllowedHostnames,
	originValidationResponse,
	type McpServer,
} from '@modelcontextprotocol/server';

export interface HttpServer {
	fetch(request: Request): Promise<Response>;
	close(): Promise<void>;
}

/** What a page of another site may do here, for one that was let in: some clients run in a browser. */
const leaveFor = (origin: string, asked: string | null): Record<string, string> => ({
	'Access-Control-Allow-Origin': origin,
	'Access-Control-Allow-Methods': 'GET, POST, DELETE',
	...(asked && { 'Access-Control-Allow-Headers': asked }),
	'Access-Control-Expose-Headers': 'Mcp-Session-Id, WWW-Authenticate',
	Vary: 'Origin',
});

/** `hosts`: the names it is reached by besides those of this computer. */
export function httpServer(createServer: () => McpServer, hosts: readonly string[]): HttpServer {
	const handler = createMcpHandler(createServer);
	const known = [...localhostAllowedHostnames(), ...hosts];
	return {
		async fetch(request) {
			const { pathname } = new URL(request.url);
			// Asked by whatever watches over the server, by any name.
			if (pathname === '/healthz') return new Response('ok');
			const refused =
				hostHeaderValidationResponse(request, known) ?? originValidationResponse(request, known);
			if (refused) return refused;
			if (pathname !== '/mcp') return new Response('MCP is at /mcp.', { status: 404 });
			const origin = request.headers.get('Origin');
			const leave = origin
				? leaveFor(origin, request.headers.get('Access-Control-Request-Headers'))
				: {};
			if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: leave });
			const answer = await handler.fetch(request);
			for (const [name, value] of Object.entries(leave)) answer.headers.set(name, value);
			return answer;
		},
		close: () => handler.close(),
	};
}
