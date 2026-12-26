import { delimiter } from 'node:path';
import { describe, expect, it } from 'vitest';
import { settingsFrom, SettingsError } from './settings.ts';

describe('the settings', () => {
	it('are for a client on this computer, with nothing to read with, where nothing is said', () => {
		expect(settingsFrom([], {})).toEqual({
			modelServer: null,
			folders: [],
			http: null,
			steering: true,
			telemetry: false,
		});
		expect(settingsFrom([], { RA_ATR_MODEL_SERVER: ' ', RA_ATR_MODEL: 'x' })).toMatchObject({
			modelServer: null,
		});
	});

	it('take the model server from the variables', () => {
		const env = {
			RA_ATR_MODEL_SERVER: ' http://gpu:8000 ',
			RA_ATR_MODEL: 'htr',
			RA_ATR_MODEL_KEY: ' key ',
			RA_ATR_MODEL_PROMPT: 'Read the page.\nKeep its lines.',
		};
		const prompt = 'Read the page.\nKeep its lines.';
		expect(settingsFrom([], env)).toMatchObject({
			modelServer: { url: 'http://gpu:8000', model: 'htr', key: 'key', prompt },
		});
		// A variable that is set to nothing is not set.
		const unset = { RA_ATR_MODEL: '', RA_ATR_MODEL_KEY: '', RA_ATR_MODEL_PROMPT: ' ' };
		expect(settingsFrom([], { ...env, ...unset }).valueOf()).toMatchObject({
			modelServer: {
				url: 'http://gpu:8000',
				model: undefined,
				key: undefined,
				prompt: undefined,
			},
		});
	});

	it('take folders from both', () => {
		const env = { RA_ATR_FOLDERS: ['/b', '', '/c'].join(delimiter) };
		expect(settingsFrom(['--folder', '/a', '--folder', '/d'], env)).toMatchObject({
			folders: ['/a', '/d', '/b', '/c'],
		});
	});

	it('listen on this computer alone, unless they are told otherwise', () => {
		expect(settingsFrom(['--http'], {})).toMatchObject({
			http: { host: '127.0.0.1', port: 3001, hosts: [] },
		});
		const env = { RA_ATR_MCP_HOSTS: 'mcp.example.org, ra-atr' };
		expect(settingsFrom(['--http', '--host', '0.0.0.0', '--port', '80'], env)).toMatchObject({
			http: { host: '0.0.0.0', port: 80, hosts: ['mcp.example.org', 'ra-atr'] },
		});
		// Port 0 is whichever is free.
		for (const port of [0, 65_535])
			expect(settingsFrom(['--http', `--port=${port}`], {})).toMatchObject({ http: { port } });
	});

	it('tell nobody how the server does, unless that is asked for', () => {
		const env = { OTEL_EXPORTER_OTLP_ENDPOINT: 'http://collector:4318' };
		expect(settingsFrom([], env)).toMatchObject({ telemetry: false });
		for (const [said, telemetry] of [
			['true', true],
			['TRUE ', true],
			['1', true],
			['false', false],
			['', false],
			['untrue', false],
		])
			expect(settingsFrom([], { ...env, RA_ATR_OTEL_ENABLED: said as string })).toMatchObject({
				telemetry,
			});
	});

	it('let an assistant show something in an open reader, unless that is forbidden', () => {
		const steering = (said: string) => settingsFrom([], { RA_ATR_MCP_STEERING: said });
		for (const said of ['false', ' FALSE', '0'])
			expect(steering(said)).toMatchObject({ steering: false });
		for (const said of ['', 'true', '1']) expect(steering(said)).toMatchObject({ steering: true });
	});

	it('never offer a folder to a network', () => {
		expect(() => settingsFrom(['--http', '--folder', '/a'], {})).toThrow(SettingsError);
		expect(() => settingsFrom(['--http'], { RA_ATR_FOLDERS: '/a' })).toThrow('leave out --http');
	});

	it.each([
		[['--prot', '1']],
		[['--http', '--port', 'x']],
		[['--http', '--port', '65536']],
		[['--http', '--port=-1']],
		[['--http', '--port', '1.5']],
		[['A0065848']],
	])('refuse %j', (args) => {
		expect(() => settingsFrom(args, {})).toThrow(SettingsError);
	});

	it('are none where help is wanted', () => {
		expect(settingsFrom(['-h', '--http'], {})).toBe('help');
	});
});
