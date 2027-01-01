import { expect, it } from 'vitest';
import { asButton, beginning } from './flow.ts';

const menu = { x: 100, y: 40, width: 400, height: 200 };

it('puts a menu where its button is, as large as that', () => {
	const { transform } = asButton({ x: 90, y: 10, width: 100, height: 20 }, menu, 8);
	expect(transform).toBe('translate(-10px, -30px) scale(0.25, 0.1)');
});

it('keeps the corners as round as they are, however much it is pressed together', () => {
	const { borderRadius } = asButton({ x: 90, y: 10, width: 100, height: 20 }, menu, 8);
	expect(borderRadius).toBe('32px / 80px');
});

it('changes nothing about a menu that is where it belongs', () => {
	expect(asButton(menu, menu, 8)).toEqual({
		transform: 'translate(0px, 0px) scale(1, 1)',
		borderRadius: '8px / 8px',
	});
});

it('begins a menu that opens to the side at the edge of its row, and not over it', () => {
	const row = { x: 300, y: 50, width: 200, height: 30 };
	expect(beginning(row, 'left')).toEqual({ x: 288, y: 50, width: 12, height: 30 });
	expect(beginning(row, 'right')).toEqual({ x: 500, y: 50, width: 12, height: 30 });
	expect(beginning(row, 'bottom')).toEqual(row);
});
