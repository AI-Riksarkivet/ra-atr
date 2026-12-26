/** For tests: clients that speak with a server without a network between them. */
import {
	Client,
	InMemoryTransport,
	StreamableHTTPClientTransport,
	type ClientCapabilities,
} from '@modelcontextprotocol/client';
import { createMcpHandler, type McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';

/** What a client says that shows apps. */
export const SHOWS_APPS: ClientCapabilities = {
	extensions: { 'io.modelcontextprotocol/ui': { mimeTypes: ['text/html;profile=mcp-app'] } },
};

const clientThat = (capabilities: ClientCapabilities, mode: 'auto' | 'legacy') =>
	new Client({ name: 'test', version: '1' }, { capabilities, versionNegotiation: { mode } });

/** One that asks over HTTP. */
export async function clientOf(
	createServer: () => McpServer,
	mode: 'auto' | 'legacy' = 'auto',
	can: ClientCapabilities = {},
): Promise<Client> {
	const handler = createMcpHandler(createServer);
	const client = clientThat(can, mode);
	const fetch = (url: string | URL, init?: RequestInit) => handler.fetch(new Request(url, init));
	await client.connect(
		new StreamableHTTPClientTransport(new URL('http://test.local/mcp'), { fetch }),
	);
	return client;
}

/** One that has started the server itself, and stays with it. */
export async function starterOf(
	createServer: () => McpServer,
	mode: 'auto' | 'legacy',
	can: ClientCapabilities = {},
): Promise<Client> {
	const [here, there] = InMemoryTransport.createLinkedPair();
	serveStdio(createServer, { transport: there });
	const client = clientThat(can, mode);
	await client.connect(here);
	return client;
}

/** The text of a tool's answer. */
export const said = ({ content }: Awaited<ReturnType<Client['callTool']>>): string =>
	content.map((block) => (block.type === 'text' ? block.text : `(${block.type})`)).join('\n');
