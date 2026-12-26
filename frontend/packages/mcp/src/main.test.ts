/** The command itself, as a client or a container starts it. */
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
	Client,
	StreamableHTTPClientTransport,
	type Transport,
} from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { said } from './client.fixtures.ts';

const MAIN = join(import.meta.dirname, 'main.ts');

let folder: string;
beforeAll(async () => {
	folder = await mkdtemp(join(tmpdir(), 'ra-atr-mcp-'));
	await writeFile(join(folder, 'secret letter.png'), 'not looked at');
});
afterAll(() => rm(folder, { recursive: true }));

/** What a collector gets, by the path that it is sent to. */
let sent: Map<string, unknown[]>;
let collector: ReturnType<typeof Bun.serve>;
beforeEach(() => {
	sent = new Map();
	collector = Bun.serve({
		port: 0,
		async fetch(request) {
			const { pathname } = new URL(request.url);
			sent.set(pathname, [...(sent.get(pathname) ?? []), await request.json()]);
			return Response.json({});
		},
	});
});
afterEach(() => collector.stop(true));

async function clientOver(transport: Transport): Promise<Client> {
	const versionNegotiation = { mode: 'auto' } as const;
	const client = new Client({ name: 'test', version: '1' }, { versionNegotiation });
	await client.connect(transport);
	return client;
}

/** A client that has started the server with these variables. */
const starter = (env: Record<string, string>): Promise<Client> => {
	const args = [MAIN, '--folder', folder];
	return clientOver(
		new StdioClientTransport({ command: process.execPath, args, env, stderr: 'ignore' }),
	);
};

const offers = (client: Client): string[] =>
	Object.keys(client.getServerCapabilities()?.extensions ?? {}).toSorted();

const run = (args: string[], env: Record<string, string> = {}) =>
	Bun.spawn([process.execPath, MAIN, ...args], {
		env: { PATH: process.env.PATH!, ...env },
		stdout: 'pipe',
		stderr: 'pipe',
	});

describe('the command', () => {
	it('serves the client that starts it, and says how to work with readings', async () => {
		const client = await starter({ OTEL_EXPORTER_OTLP_ENDPOINT: collector.url.href });
		expect(offers(client)).toEqual([
			'io.modelcontextprotocol/events',
			'io.modelcontextprotocol/skills',
		]);
		const listed = await client.callTool({ name: 'list_scans', arguments: {} });
		expect(said(listed)).toBe('secret letter.png');
		const { contents } = await client.readResource({ uri: 'skill://read-archive-pages/SKILL.md' });
		expect(contents).toEqual([
			expect.objectContaining({ text: expect.stringMatching(/^---\nname: read-archive-pages\n/) }),
		]);
		await client.close();
		// Nobody has asked to be told.
		await Bun.sleep(100);
		expect(sent.size).toBe(0);
	});

	it('tells a collector of its calls where it is asked to, the last ones too', async () => {
		const client = await starter({
			RA_ATR_OTEL_ENABLED: 'true',
			OTEL_EXPORTER_OTLP_ENDPOINT: collector.url.href,
			OTEL_RESOURCE_ATTRIBUTES: 'deployment.environment.name=trial',
		});
		// A client that traces what it does finds these calls in its own trace.
		const trace = '0af7651916cd43dd8448eb211c80319c';
		const _meta = { traceparent: `00-${trace}-b7ad6b7169203331-01` };
		await client.callTool({ name: 'read_page', arguments: { source: 'secret letter.png' }, _meta });
		await client.close();
		await expect.poll(() => [...sent.keys()].toSorted()).toEqual(['/v1/metrics', '/v1/traces']);
		const traces = JSON.stringify(sent.get('/v1/traces'));
		const idOf = (name: string, id: string) =>
			new RegExp(`{"traceId":"${trace}"[^{}]*"${id}":"(\\w+)"[^{}]*"name":"${name}"`).exec(
				traces,
			)?.[1];
		expect(idOf('tools/call read_page', 'spanId')).toBeTruthy();
		expect(idOf('find scan', 'parentSpanId')).toBe(idOf('tools/call read_page', 'spanId'));
		expect(traces).toMatch(/"service.name","value":{"stringValue":"ra-atr-mcp"/);
		expect(traces).toMatch(/"deployment.environment.name","value":{"stringValue":"trial"/);
		expect(JSON.stringify(sent.get('/v1/metrics'))).toContain('"mcp.server.operation.duration"');
		expect(traces).not.toContain('secret');
	});

	it('listens where it is told to, until it is stopped', async () => {
		const server = run(['--http', '--port', '0']);
		let log = '';
		for await (const text of server.stderr.pipeThrough(new TextDecoderStream())) {
			log += text;
			if (/listening on/.test(log)) break;
		}
		const [address] = log.match(/http:\S+\/mcp/)!;
		expect((await fetch(address.replace('/mcp', '/healthz'))).status).toBe(200);
		const client = await clientOver(new StreamableHTTPClientTransport(new URL(address)));
		// There are no folders that it could tell of.
		expect(offers(client)).toEqual(['io.modelcontextprotocol/skills']);
		server.kill('SIGTERM');
		expect(await server.exited).toBe(0);
	});

	it('says how it is used', async () => {
		const server = run(['--help']);
		expect(await server.exited).toBe(0);
		expect(await new Response(server.stdout).text()).toContain('RA_ATR_MODEL_SERVER');
	});

	it('says what is wrong with how it was started', async () => {
		const server = run(['--port', 'x']);
		expect(await server.exited).toBe(2);
		expect(await new Response(server.stdout).text()).toBe('');
		expect(await new Response(server.stderr).text()).toMatch(
			/^"x" is no port\.\n\n[^]*RA_ATR_MODEL_SERVER/,
		);
	});
});
