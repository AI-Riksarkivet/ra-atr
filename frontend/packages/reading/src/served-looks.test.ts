import { describe, expect, it } from 'vitest';
import { looksIn } from './served-looks.ts';

/* Files as NumPy writes them: `np.save` of an array of 16-bit numbers, unless it is said. */
/** [9, 0, 1, 27, 53], a row each with one layer and one expert. */
const CELLS =
	'k05VTVBZAQB2AHsnZGVzY3InOiAnPHUyJywgJ2ZvcnRyYW5fb3JkZXInOiBGYWxzZSwgJ3NoYXBlJzogKDUsIDEsIDEpLCB9ICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIAoJAAAAAQAbADUA';
/** The same as vLLM 0.34 writes them: two layers a row, the second one empty. */
const LAYERED =
	'k05VTVBZAQB2AHsnZGVzY3InOiAnPHUyJywgJ2ZvcnRyYW5fb3JkZXInOiBGYWxzZSwgJ3NoYXBlJzogKDUsIDIsIDEpLCB9ICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIAoJAAAAAAAAAAEAAAAbAAAANQAAAA==';
/** Two rows of a model that has experts, one in each of two layers. */
const EXPERT =
	'k05VTVBZAQB2AHsnZGVzY3InOiAnPHUyJywgJ2ZvcnRyYW5fb3JkZXInOiBGYWxzZSwgJ3NoYXBlJzogKDIsIDIsIDEpLCB9ICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIAoBAAIAAwAEAA==';
/** The same with two in each row. */
const EXPERTS =
	'k05VTVBZAQB2AHsnZGVzY3InOiAnPHUyJywgJ2ZvcnRyYW5fb3JkZXInOiBGYWxzZSwgJ3NoYXBlJzogKDIsIDEsIDIpLCB9ICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIAoBAAIAAwAEAA==';
/** The same of few experts, in 8-bit numbers. */
const FEW_EXPERTS =
	'k05VTVBZAQB2AHsnZGVzY3InOiAnfHUxJywgJ2ZvcnRyYW5fb3JkZXInOiBGYWxzZSwgJ3NoYXBlJzogKDIsIDIsIDEpLCB9ICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIAoBAgME';

const PAGE = { width: 1000, height: 1500 };

describe('looksIn', () => {
	it.each([
		['one number a token', CELLS],
		['one a layer', LAYERED],
	])('gives the cell of each token that was written, those of the ask left out: %s', (_, file) => {
		expect(looksIn(file, 3, PAGE, PAGE)?.of).toEqual([[[1, 1]], [[27, 1]], [[53, 1]]]);
	});

	it('lays the cells on the picture as the model saw it', () => {
		// 1000 pixels are 16 cells of 64, the last of them partly empty.
		expect(looksIn(CELLS, 3, PAGE, PAGE)?.geometry).toEqual({
			content: [1000, 1500],
			cols: 16,
			scale: [1, 1],
		});
		// The model takes no more than 2048 pixels of height, and the picture that was sent had been made smaller.
		const [given, sent] = [
			{ width: 4000, height: 6000 },
			{ width: 2000, height: 3000 },
		];
		expect(looksIn(CELLS, 3, given, sent)?.geometry).toEqual({
			content: [1365, 2048],
			cols: 22,
			scale: [4000 / 1365, 6000 / 2048],
		});
	});

	it.each([
		['fewer rows than tokens', CELLS, 6, PAGE],
		['cells that the picture does not have', CELLS, 3, { width: 60, height: 100 }],
		['the expert of each layer', EXPERT, 2, PAGE],
		['several experts', EXPERTS, 2, PAGE],
		['few experts', FEW_EXPERTS, 2, PAGE],
		['another file', btoa('something else'), 1, PAGE],
		['nothing', '', 1, PAGE],
		['what is no file', '*', 1, PAGE],
	])('takes %s for no answer', (_, file, written, size) => {
		expect(looksIn(file, written, size, size)).toBeUndefined();
	});
});
