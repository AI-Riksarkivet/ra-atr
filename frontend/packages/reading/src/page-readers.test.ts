import { expect, it } from 'vitest';
import { titleOf } from './page-readers.ts';

it.each([
	['Gabriel/diffu-nemotron-parse-htr', 'Swemotron-HTR'],
	['swemotron-htr', 'Swemotron-HTR'],
	['nvidia/Nemotron-3.5-Parse', 'Nemotron'],
	['somebody/else', 'somebody/else'],
	// A server that was given no name for it says where it lies.
	['/models/LightOnOCR-2-1B-Q8_0.gguf', 'LightOnOCR-2-1B-Q8_0'],
	['C:\\models\\glm-ocr-00001-of-00002.gguf', 'glm-ocr'],
	['Qwen3.5-4B-Q4_K_M.gguf', 'Qwen3.5-4B-Q4_K_M'],
	['/data/models/dots.ocr', 'dots.ocr'],
	['/models/', '/models/'],
])('a model that a server has as %s is called %s', (name, title) => {
	expect(titleOf(name)).toBe(title);
});
