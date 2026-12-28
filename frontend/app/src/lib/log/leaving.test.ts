import { describe, expect, it } from 'vitest';
import { leaving, withoutNames } from './leaving.ts';

describe('before it leaves the computer, what an error says', () => {
	it.each([
		// A piece of an answer that is no JSON, whatever stands in it.
		[`Unexpected token 'K', "Kära "Syster" jag"... is not valid JSON`, `Unexpected token 'K', "…"`],
		['Missing: "pictures/00001 Kalles brev.jpg"', 'Missing: "…"'],
		['Riksarkivet says none: "SE/RA/310187/1"', 'Riksarkivet says none: "…"'],
		// One that was cut off.
		['It says "Kära\nSys', 'It says "…"'],
		['Could not load blob:https://a.example/1234-5678', 'Could not load <address>'],
		["{'url': 'data:image/jpeg;base64,/9j/4AAQSk'}", "{'url': '<address>"],
		// What a server was sent, with a person's own prompt in it, as programs in Python quote it.
		[
			"[{'loc': ('body', 'n'), 'msg': 'Field required', 'input': {'messages': [{'role': 'user'}]}}]",
			"[{'loc': ('body', 'n'), 'msg': 'Field required', '…'",
		],
		[
			"Not a message: {'role': 'user', 'content': 'Keep the long s.'}",
			"Not a message: {'role': 'user', '…'",
		],
		["{'type': 'text', 'text': 'Keep\nthe long s.'}", "{'type': 'text', '…'"],
		["{'model': 'm', 'prompt': 'Keep the long s.'}", "{'model': 'm', '…'"],
		// What pydantic says of a request, where a long value has its middle cut out.
		[
			"Input should be 'x' [type=enum, input_value={'role': 'user', 'content...the long s'}]}, input_type=dict]",
			"Input should be 'x' [type=enum, input_value=…",
		],
		[
			"Input should be a list [type=list_type, input_value='Keep the long s.', input_type=str]",
			'Input should be a list [type=list_type, input_value=…',
		],
		['http://gpu.example:8000/v1/chat', '<address>'],
		['http://10.0.0.7:8000/v1/chat', '<address>'],
		['No answer from 10.0.0.7:8000', 'No answer from <address>'],
		['No answer from localhost:8000 or min-dator.local', 'No answer from <address> or <address>'],
		[
			'failed to open file at path: /data/Brev 1882/1.jpg with error: No such file',
			'failed to open file at path: <file> with error: No such file',
		],
		['/home/anna/Mina brev/1.jpg: No such file', '<file>: No such file'],
		[String.raw`C:\Users\Anna\Mina brev\1.jpg`, '<file>'],
		// Which page of the archive's, and not that it was asked.
		[
			'Could not load https://lbiiif.riksarkivet.se/arkis!A0065848_00010/full/max/0/default.jpg (500)',
			'Could not load <lbiiif.riksarkivet.se> (500)',
		],
		['https://riksarkivet.se.example/A0065848', '<address>'],
		['Failed to parse URL from http://min dator:x', 'Failed to parse URL from <address> dator:x'],
		['Failed to parse URL from http://[gpu', 'Failed to parse URL from <address>'],
	])('%s', (said, left) => {
		expect(withoutNames(said)).toBe(left);
	});

	it.each([
		// Whose app it is stays behind, and which part of it does not.
		[
			'at f (https://a.example/ra-atr/_app/immutable/chunks/x.js:1:23)',
			'at f (/_app/immutable/chunks/x.js:1:23)',
		],
		['f@tauri://localhost/_app/immutable/chunks/x.js:1:23', 'f@/_app/immutable/chunks/x.js:1:23'],
		// The signature lets whoever has it into a private Space.
		[
			'at f (https://a.example/_app/immutable/workers/x.js?__sign=eyJh.b-c_d:1:23)',
			'at f (/_app/immutable/workers/x.js:1:23)',
		],
		[
			'Could not load https://a.example/decoders/q8v.onnx (404).',
			'Could not load /decoders/q8v.onnx (404).',
		],
		[
			'Could not load https://a.example/encoders/fast16/head.onnx (404).',
			'Could not load /encoders/fast16/head.onnx (404).',
		],
		[
			'https://huggingface.co/Gabriel/x/resolve/main/a.onnx?token=1 (404)',
			'huggingface.co/Gabriel/x/resolve/main/a.onnx (404)',
		],
		[
			'https://svelte.dev/e/effect_update_depth_exceeded',
			'svelte.dev/e/effect_update_depth_exceeded',
		],
		[
			"Failed to execute 'postMessage' on 'Worker': it is gone",
			"Failed to execute 'postMessage' on 'Worker': it is gone",
		],
		['WebGPU device error(3): out of memory', 'WebGPU device error(3): out of memory'],
	])('keeps what helps: %s', (said, left) => {
		expect(withoutNames(said)).toBe(left);
	});

	it('is taken out of its places in the program, too', () => {
		const stack =
			'at f (http://localhost:5173/_app/x.js:1:2)\nat http://localhost:5173/viewer?volume=1:2';
		expect(leaving({ type: 'TypeError', message: 'from 10.0.0.7', stack })).toEqual({
			type: 'TypeError',
			message: 'from <address>',
			stack: 'at f (/_app/x.js:1:2)\nat <address>',
		});
		expect(leaving({ type: 'Error', message: 'no' })).toEqual({ type: 'Error', message: 'no' });
	});
});
