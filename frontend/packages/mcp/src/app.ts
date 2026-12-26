/** The app that a chat shows beside a tool's answer: its page, and which of the tools are only of use with it. */
import type { McpUiResourceMeta } from '@modelcontextprotocol/ext-apps';
import {
	getUiCapability,
	registerAppResource,
	RESOURCE_MIME_TYPE,
} from '@modelcontextprotocol/ext-apps/server';
import {
	CLIENT_CAPABILITIES_META_KEY,
	type ClientCapabilities,
	type McpServer,
	type ServerContext,
	type Tool,
} from '@modelcontextprotocol/server';

export const READER = 'ui://ra-atr/reader.html';

/** Where the archive's pictures are. The app asks nobody but it and this server. */
const ARCHIVE = 'https://lbiiif.riksarkivet.se';

/** What the app asks of the chat. */
const ui: McpUiResourceMeta = {
	csp: { connectDomains: [ARCHIVE], resourceDomains: [ARCHIVE] },
	permissions: { clipboardWrite: {} },
	prefersBorder: true,
	availableDisplayModes: ['inline', 'fullscreen'],
};

/** Hands out the app's page to whoever shows it. */
export function serveApp(server: McpServer, html: string): void {
	registerAppResource(
		server,
		'Reader',
		READER,
		{
			title: 'Reader',
			description: 'A page beside its text, and a place to hand in a picture',
			_meta: { ui },
		},
		() => ({
			contents: [{ uri: READER, mimeType: RESOURCE_MIME_TYPE, text: html, _meta: { ui } }],
		}),
	);
}

/** What the client says that it can do; undefined for one that was not heard on it. */
function canOf(server: McpServer, { mcpReq }: ServerContext): ClientCapabilities | undefined {
	// Newer clients say it with every request; the library's own type of that is empty.
	const said = mcpReq.envelope as
		| { [CLIENT_CAPABILITIES_META_KEY]?: ClientCapabilities }
		| undefined;
	return said?.[CLIENT_CAPABILITIES_META_KEY] ?? server.server.getClientCapabilities();
}

/** Whether the client shows apps. One that was not heard on it may. */
export function mayShowApps(server: McpServer, ctx: ServerContext): boolean {
	const can = canOf(server, ctx);
	return !can || Boolean(getUiCapability(can)?.mimeTypes?.includes(RESOURCE_MIME_TYPE));
}

/** Leaves these tools out for a client that shows no apps: it would offer them to its model, which cannot use them. */
export function onlyWithApps(server: McpServer, names: readonly string[]): void {
	server.server.use('tools/list', async (request, ctx, next) => {
		const result = await next(request, ctx);
		if (mayShowApps(server, ctx)) return result;
		const { tools } = result as { tools: Tool[] };
		return { ...result, tools: tools.filter(({ name }) => !names.includes(name)) };
	});
}
