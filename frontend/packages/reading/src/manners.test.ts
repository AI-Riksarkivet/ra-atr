import { describe, expect, it } from 'vitest';
import { PROMPT } from './dialect.ts';
import { isOurs, mannerOf, OURS, type OwnPrompt, readerAmong, wordsFor } from './manners.ts';
import { SCHEMA } from './regions.ts';

const PICTURE = 'data:image/jpeg;base64,AQID';
/** What the message about a picture has, piece by piece. */
const contentOf = (asked: Readonly<Record<string, unknown>>) =>
	(asked.messages as { content: { type: string; text?: string }[] }[])[0]!.content;
const textIn = (asked: Readonly<Record<string, unknown>>) =>
	contentOf(asked).find(({ type }) => type === 'text')?.text;

describe('isOurs', () => {
	it.each([
		['swemotron-htr', undefined, true],
		['nemotron', undefined, true],
		['nvidia/NVIDIA-Nemotron-Parse-2.0', undefined, true],
		// A server may give it any name, and say where it has it from.
		['reader', 'Gabriel/diffu-nemotron-parse-htr', true],
		['reader', '/models/diffu-nemotron-parse-htr-2027', true],
		['nvidia/nemotron-nano-12b-v2-vl', undefined, undefined],
		['reader', '/model', undefined],
		['reader', 'lightonai/LightOnOCR-3-1B', false],
		['deepseek-ocr:3b', undefined, false],
	])('a model named %s, from %s: %s', (name, root, known) => {
		expect(isOurs({ name, root })).toBe(known);
	});
});

describe('wordsFor', () => {
	it.each([
		['lightonai/LightOnOCR-3-4B', 'grounding'],
		['lightonai/LightOnOCR-2-1B', ''],
		['deepseek-ai/DeepSeek-OCR-2', '<|grounding|>Convert the document to markdown.'],
		['baidu/Unlimited-OCR', '<image>document parsing.'],
		['baidu/Unlimited-OCR-2', '<PAGE><image>Multi page parsing.'],
		['ibm-granite/granite-docling-258M', 'Convert this page to docling.'],
	])('%s is asked in its own: %s', (name, words) => {
		expect(wordsFor({ name })).toEqual({ words, isKnown: true });
	});

	it('has words of ours for one that nobody knows, and for those that read well with them', () => {
		const { words, isKnown } = wordsFor({ name: 'Qwen/Qwen3.5-4B' })!;
		expect(words).toMatch(/^Read the text on this page/);
		expect(isKnown).toBe(false);
		for (const name of [
			'zai-org/GLM-OCR',
			'datalab-to/chandra-ocr-2',
			'allenai/olmOCR-2-7B-1025-FP8',
		])
			expect(wordsFor({ name })).toEqual({ words, isKnown: true });
	});

	it('has none for a page reader of this project', () => {
		expect(wordsFor({ name: 'swemotron-htr' })).toBeNull();
	});
});

describe('a request', () => {
	it("has the project's own prompt before the picture for its page readers", () => {
		const content = contentOf(OURS.ask(PICTURE, false));
		expect(content.map(({ type }) => type)).toEqual(['text', 'image_url']);
		expect(content[0]!.text).toBe(PROMPT);
	});

	it('has the picture before the words for others', () => {
		const content = contentOf(mannerOf({ name: 'glm-ocr' }).ask(PICTURE, false));
		expect(content.map(({ type }) => type)).toEqual(['image_url', 'text']);
	});

	it('has the picture alone for one that knows no words', () => {
		const content = contentOf(mannerOf({ name: 'LightOnOCR-2-1B' }).ask(PICTURE, false));
		expect(content.map(({ type }) => type)).toEqual(['image_url']);
	});

	it.each(['DeepSeek-OCR', 'Unlimited-OCR', 'Unlimited-OCR-2', 'granite-docling-258M'])(
		'has the marks of a model kept that a server would leave out: %s',
		(name) => {
			expect(mannerOf({ name }).ask(PICTURE, false)).toMatchObject({ skip_special_tokens: false });
			expect(mannerOf({ name: 'Qwen3.5' }).ask(PICTURE, false)).not.toHaveProperty(
				'skip_special_tokens',
			);
		},
	);

	it.each([
		['DeepSeek-OCR-2', { ngram_size: 30, window_size: 90, whitelist_token_ids: [128821, 128822] }],
		['Unlimited-OCR', { ngram_size: 35, window_size: 128 }],
		['Unlimited-OCR-2', { ngram_size: 35, window_size: 1024 }],
	])('has the numbers for the ban on repeats of the authors: %s', (name, vllm_xargs) => {
		expect(mannerOf({ name }).ask(PICTURE, false)).toMatchObject({ vllm_xargs });
	});

	it('has what a person wrote instead, but for a table', () => {
		const manner = mannerOf({ name: 'Qwen3.5' }, { words: 'Läs sidan.' });
		expect(textIn(manner.ask(PICTURE, false))).toBe('Läs sidan.');
		expect(textIn(manner.ask(PICTURE, true))).toMatch(/HTML table/);
		// Nothing is what a person may want to say, too.
		expect(
			textIn(mannerOf({ name: 'Qwen3.5' }, { words: ' ' }).ask(PICTURE, false)),
		).toBeUndefined();
		expect(textIn(mannerOf({ name: 'LightOnOCR-3-1B' }, { words: 'x' }).ask(PICTURE, true))).toBe(
			'x',
		);
	});

	it('asks for a table in the words that a model has for it', () => {
		expect(textIn(mannerOf({ name: 'GLM-OCR' }).ask(PICTURE, true))).toBe('Table Recognition:');
		expect(textIn(mannerOf({ name: 'LightOnOCR-3-1B' }).ask(PICTURE, true))).toBe('grounding');
		for (const name of ['chandra-ocr-2', 'olmOCR-2'])
			expect(textIn(mannerOf({ name }).ask(PICTURE, true))).toMatch(/HTML table/);
		// A row of empty cells repeats itself.
		expect(OURS.ask(PICTURE, true)).toMatchObject({ vllm_xargs: { no_repeat_ngram_size: 20 } });
	});

	it('asks a model that nobody knows not to think first, or little', () => {
		expect(mannerOf({ name: 'Qwen3.5' }).besides).toMatchObject({
			chat_template_kwargs: { enable_thinking: false },
			reasoning_effort: 'low',
		});
		const known = mannerOf({ name: 'GLM-OCR' }).besides;
		expect(known).not.toHaveProperty('chat_template_kwargs');
		expect(known).not.toHaveProperty('reasoning_effort');
	});

	it('has the picture at the size that a model was trained with', () => {
		expect(OURS.side).toBeUndefined();
		expect(mannerOf({ name: 'olmOCR-2' }).side).toBe(1288);
		expect(mannerOf({ name: 'LightOnOCR-2-1B' }).side).toBe(1540);
		expect(mannerOf({ name: 'LightOnOCR-3-1B' }).side).toBe(2048);
	});
});

describe('a model that is asked for regions', () => {
	const manner = mannerOf({ name: 'Qwen3.5' }, { asRegions: true });

	it('is asked for the text, and in which form it is to answer', () => {
		const text = textIn(manner.ask(PICTURE, false))!;
		expect(text).toMatch(/^Read the text on this page/);
		expect(text).toMatch(/\n\nAnswer with JSON and nothing else/);
		expect(text).not.toMatch(/Markdown|HTML/);
		// What a person may change of it is the first half.
		const { words, isKnown } = wordsFor({ name: 'Qwen3.5' }, true)!;
		expect(text.startsWith(`${words}\n\nAnswer`)).toBe(true);
		expect(isKnown).toBe(false);
	});

	it('is told that form behind the words of a person, too', () => {
		const asked = (words: string) =>
			textIn(mannerOf({ name: 'Qwen3.5' }, { words, asRegions: true }).ask(PICTURE, false));
		expect(asked('Läs marginalen.')).toMatch(/^Läs marginalen\.\n\nAnswer with JSON/);
		expect(asked(' ')).toMatch(/^Answer with JSON/);
	});

	it('writes a table in it as well', () => {
		const text = textIn(manner.ask(PICTURE, true));
		expect(text).toMatch(/^Read this table/);
		expect(text).toMatch(/\n\nAnswer with JSON/);
		expect(text).not.toMatch(/HTML/);
	});

	it('is held to it by a server that can do so, and has room for twice as long an answer', () => {
		expect(manner.besides).toMatchObject({
			response_format: { type: 'json_schema', json_schema: { strict: true, schema: SCHEMA } },
			max_tokens: 18_000,
		});
		const usual = mannerOf({ name: 'Qwen3.5' }).besides;
		expect(usual).toMatchObject({ max_tokens: 9000 });
		expect(usual).not.toHaveProperty('response_format');
	});

	it('is none that is known: such a model knows its own form alone', () => {
		const known = { name: 'glm-ocr' };
		const asked = mannerOf(known, { asRegions: true });
		expect(asked.ask(PICTURE, false)).toEqual(mannerOf(known).ask(PICTURE, false));
		expect(asked.besides).toEqual(mannerOf(known).besides);
		expect(wordsFor(known, true)).toEqual(wordsFor(known));
	});
});

describe('what of a prompt is the own of a person', () => {
	const own = (name: string, prompt?: OwnPrompt) => mannerOf({ name }, prompt).own;

	it('is what they wrote, also nothing, and that they want regions', () => {
		expect(own('Qwen3.5', { words: 'Läs.', asRegions: true })).toEqual({
			words: 'Läs.',
			asRegions: true,
		});
		expect(own('Qwen3.5', { words: '' })).toEqual({ words: '' });
		// Without so much as an empty place for the words, for it is kept as it is.
		expect(own('Qwen3.5', { asRegions: true })).toStrictEqual({ asRegions: true });
	});

	it('is nothing where it is asked as usual, or does not heed what they want', () => {
		expect(own('Qwen3.5')).toBeUndefined();
		expect(own('Qwen3.5', {})).toBeUndefined();
		expect(own('glm-ocr', { asRegions: true })).toBeUndefined();
		expect(own('glm-ocr', { words: 'x', asRegions: true })).toEqual({ words: 'x' });
		expect(OURS.own).toBeUndefined();
	});
});

describe('readerAmong', () => {
	const models = ['llama', 'glm-ocr', 'swemotron-htr', 'qwen'].map((name) => ({ name }));
	const named = (wanted?: string, among = models) => readerAmong(among, wanted)?.name;

	it('takes the wanted one, else one of this project, else one that is known', () => {
		expect(named('qwen')).toBe('qwen');
		expect(named('gone')).toBe('swemotron-htr');
		expect(named(undefined, models.toSpliced(2, 1))).toBe('glm-ocr');
		expect(named(undefined, [{ name: 'my-ocr' }, { name: 'granite-docling' }])).toBe(
			'granite-docling',
		);
	});

	it.each(['my-htr', 'qwen2.5vl:7b', 'Qwen2.5-VL-7B-Instruct', 'llama3.2-vision', 'some-OCR'])(
		'takes one that seems to read before others: %s',
		(name) => {
			expect(named(undefined, [{ name: 'llama' }, { name: 'marvl2' }, { name }])).toBe(name);
		},
	);

	it('takes the first where no name says anything', () => {
		expect(named(undefined, [{ name: 'llama' }, { name: 'qwen' }])).toBe('llama');
		expect(named(undefined, [])).toBeUndefined();
	});
});
