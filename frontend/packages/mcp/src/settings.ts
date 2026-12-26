/** How whoever runs the server has set it up: by variables, as a container is, and by what stands behind the command. */
import { delimiter } from 'node:path';
import { parseArgs } from 'node:util';
import type { ModelServer } from './model-server.ts';

export interface Settings {
	/** Null where none is set: then nothing can be read. */
	modelServer: ModelServer | null;
	/** Whose pictures may be read. Only for a client on the same computer. */
	folders: string[];
	/** Where it listens; null: it speaks over its input and output with the client that started it. */
	http: { host: string; port: number; hosts: string[] } | null;
	/** Whether a model can have something shown in a reader that is open. */
	steering: boolean;
	/** Whether an OpenTelemetry collector is told how the server does. */
	telemetry: boolean;
}

export const HELP = `Reads scans for an assistant, over the Model Context Protocol.

  ra-atr-mcp [--folder <path>]...          for a client that starts it on this computer
  ra-atr-mcp --http [--host 127.0.0.1] [--port 3001]

  --folder <path>   pictures in it may be read; may be given several times
  --http            listen on http://<host>:<port>/mcp

Variables:
  RA_ATR_MODEL_SERVER   the address of the server that has the model, e.g. http://localhost:8000
  RA_ATR_MODEL          the model's name there; unset: the one that seems meant for pages
  RA_ATR_MODEL_PROMPT   what it is asked, for a model other than Swemotron-HTR and Nemotron; unset: the usual words
  RA_ATR_MODEL_KEY      its API key, if it wants one
  RA_ATR_FOLDERS        the same as --folder, divided by "${delimiter}"
  RA_ATR_MCP_HOSTS      with --http: the names it is reached by besides localhost, divided by commas
  RA_ATR_MCP_STEERING   false: the assistant cannot show anything in an open reader. For several servers behind
                        one address: a reader may ask another one than the assistant did
  RA_ATR_OTEL_ENABLED   true: tell the OpenTelemetry collector at OTEL_EXPORTER_OTLP_ENDPOINT how it does
`;

/** What was set wrongly, in words for whoever did. */
export class SettingsError extends Error {
	override name = 'SettingsError';
}

const listOf = (value: string | undefined, divider: string): string[] =>
	(value ?? '')
		.split(divider)
		.map((part) => part.trim())
		.filter(Boolean);

const OPTIONS = {
	folder: { type: 'string', multiple: true },
	http: { type: 'boolean' },
	host: { type: 'string' },
	port: { type: 'string' },
	help: { type: 'boolean', short: 'h' },
} as const;

/** What was asked for on the command line; 'help' where that is all. */
export function settingsFrom(
	args: readonly string[],
	env: Readonly<Record<string, string | undefined>>,
): Settings | 'help' {
	const given = (() => {
		try {
			return parseArgs({ args: [...args], options: OPTIONS }).values;
		} catch (error) {
			throw new SettingsError((error as Error).message);
		}
	})();
	if (given.help) return 'help';

	const url = env.RA_ATR_MODEL_SERVER?.trim();
	const folders = [...(given.folder ?? []), ...listOf(env.RA_ATR_FOLDERS, delimiter)];
	if (given.http && folders.length > 0)
		throw new SettingsError(
			'Folders are only read for a client on the same computer: leave out --http, or --folder and RA_ATR_FOLDERS.',
		);
	const port = Number(given.port ?? 3001);
	if (!Number.isInteger(port) || port < 0 || port > 65_535)
		throw new SettingsError(`"${given.port}" is no port.`);
	return {
		modelServer: url
			? {
					url,
					model: env.RA_ATR_MODEL?.trim() || undefined,
					prompt: env.RA_ATR_MODEL_PROMPT?.trim() || undefined,
					key: env.RA_ATR_MODEL_KEY?.trim() || undefined,
				}
			: null,
		folders,
		http: given.http
			? { host: given.host ?? '127.0.0.1', port, hosts: listOf(env.RA_ATR_MCP_HOSTS, ',') }
			: null,
		steering: !/^(false|0)$/i.test(env.RA_ATR_MCP_STEERING?.trim() ?? ''),
		telemetry: /^(true|1)$/i.test(env.RA_ATR_OTEL_ENABLED?.trim() ?? ''),
	};
}
