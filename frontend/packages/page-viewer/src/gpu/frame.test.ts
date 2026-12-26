import { describe, expect, it } from 'vitest';
import { FrameMeter, type MeterHost } from './frame.ts';

const host: MeterHost = { edited: () => {}, disposed: () => {} };

describe('FrameMeter.rebuilt', () => {
	it('counts the rebuilds of a canvas that counts them, from 0', () => {
		const meter = new FrameMeter('strip', host, true);
		expect(meter.reading(0).rebuilds).toBe(0);
		meter.rebuilt();
		meter.rebuilt(true);
		expect(meter.reading(0).rebuilds).toBe(2);
	});

	it('leaves a canvas that counts none reading none, however often it rebuilds', () => {
		const meter = new FrameMeter('atlas', host);
		meter.rebuilt();
		meter.rebuilt(true);
		expect(meter.reading(0).rebuilds).toBeNull();
	});
});
