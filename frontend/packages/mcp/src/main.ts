#!/usr/bin/env bun
/** The command `ra-atr-mcp`. */
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { builtApp, skills } from './built-in.ts';
import { httpServer } from './http.ts';
import { newScans } from './new-scans.ts';
import { readerOf } from './model-server.ts';
import { OpenReaders } from './open-readers.ts';
import { createServer } from './server.ts';
import { HELP, settingsFrom, SettingsError } from './settings.ts';

/** In seconds: a page can take minutes on a slow server, and nothing is sent meanwhile to who did not ask for news. */
const LONGEST_SILENCE = 255;

async function start(): Promise<void> {
	const settings = settingsFrom(process.argv.slice(2), process.env);
	if (settings === 'help') return console.log(HELP);
	const { modelServer, folders, http, steering, telemetry } = settings;
	const tellRest = telemetry ? (await import('./exporting.ts')).startExporting() : null;
	const reader = readerOf(modelServer);
	const app = await builtApp();
	if (app === null)
		console.error('ra-atr-mcp: without its app for the chat: `bun run build` makes it.');
	const extensions = [skills, ...(folders.length > 0 ? [newScans(folders)] : [])];
	const readers = steering ? new OpenReaders() : null;
	const create = () => createServer({ reader, folders, app, readers, extensions });
	/** Lets what it does come to its end first. */
	const endWith = (close: () => Promise<void>) => {
		const end = async () => {
			await close();
			await tellRest?.();
			process.exit(0);
		};
		process.once('SIGINT', end);
		process.once('SIGTERM', end);
		// A client that started it ends it by closing its input.
		process.once('beforeExit', end);
	};
	if (!http) {
		// Its output is the protocol's: whatever is for people goes to the error output.
		const { close } = serveStdio(create);
		endWith(close);
		return;
	}
	const { fetch, close } = httpServer(create, http.hosts);
	const listening = Bun.serve({
		hostname: http.host,
		port: http.port,
		idleTimeout: LONGEST_SILENCE,
		fetch,
	});
	console.error(`ra-atr-mcp: listening on http://${http.host}:${listening.port}/mcp`);
	endWith(async () => {
		await close();
		await listening.stop();
	});
}

try {
	await start();
} catch (error) {
	if (!(error instanceof SettingsError)) throw error;
	console.error(`${error.message}\n\n${HELP}`);
	process.exitCode = 2;
}
