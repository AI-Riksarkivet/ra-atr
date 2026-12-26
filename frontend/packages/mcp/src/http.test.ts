import { McpServer } from '@modelcontextprotocol/server';
import { describe, expect, it } from 'vitest';
import { httpServer } from './http.ts';

const server = httpServer(() => {
	const mcp = new McpServer({ name: 'test', version: '1' });
	mcp.registerTool('hello', {}, async () => ({ content: [{ type: 'text', text: 'hello' }] }));
	return mcp;
}, ['mcp.example.org']);

const listed = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
const ask = (url: string, headers: Record<string, string> = {}, method = 'POST') =>
	server.fetch(
		new Request(url, {
			method,
			headers: {
				Host: new URL(url).host,
				'Content-Type': 'application/json',
				Accept: 'application/json, text/event-stream',
				...headers,
			},
			...(method === 'POST' && { body: listed }),
		}),
	);

describe('the server over HTTP', () => {
	it('answers at its address, by the names it is known by', async () => {
		for (const host of ['localhost:3001', '127.0.0.1:3001', 'mcp.example.org']) {
			const answer = await ask(`http://${host}/mcp`);
			expect(answer.status).toBe(200);
			expect(await answer.text()).toContain('"hello"');
		}
		expect((await ask('http://localhost:3001/')).status).toBe(404);
	});

	it('answers nobody who asks by another name, or for another site', async () => {
		expect((await ask('http://evil.example/mcp')).status).toBe(403);
		const foreign = { Origin: 'https://evil.example' };
		expect((await ask('http://localhost:3001/mcp', foreign)).status).toBe(403);
		expect((await ask('http://localhost:3001/mcp', foreign, 'OPTIONS')).status).toBe(403);
	});

	it('lets a page of this computer ask, and says that it may', async () => {
		const page = { Origin: 'http://localhost:8080' };
		const before = await ask(
			'http://localhost:3001/mcp',
			{ ...page, 'Access-Control-Request-Headers': 'mcp-method,mcp-protocol-version' },
			'OPTIONS',
		);
		expect(before.status).toBe(204);
		expect(before.headers.get('Access-Control-Allow-Headers')).toBe(
			'mcp-method,mcp-protocol-version',
		);
		const answer = await ask('http://localhost:3001/mcp', page);
		expect(answer.status).toBe(200);
		expect(answer.headers.get('Access-Control-Allow-Origin')).toBe('http://localhost:8080');
		const plain = await ask('http://localhost:3001/mcp');
		expect(plain.headers.get('Access-Control-Allow-Origin')).toBeNull();
	});

	it('says that it is well to whoever watches over it', async () => {
		expect(await (await ask('http://10.0.0.7:3001/healthz', {}, 'GET')).text()).toBe('ok');
	});
});
