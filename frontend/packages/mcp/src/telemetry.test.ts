import { ArchiveError, EndpointError } from '@ra-atr/reading';
import { beforeAll, describe, expect, it } from 'vitest';
import { Refusal } from './refusal.ts';
import { keepSpans, toldSpans } from './telemetry.fixtures.ts';
import { timed } from './telemetry.ts';

beforeAll(keepSpans);

describe('what is told of a part of a call', () => {
	it('is what was known before, and what came of it', async () => {
		const came = (pages: number) => ({ 'ra_atr.page_count': pages });
		const known = { 'ra_atr.device': 'server' };
		expect(await timed('find pages', async () => 2, { known, came })).toBe(2);
		expect(toldSpans()).toEqual([
			{
				name: 'find pages',
				hasFailed: false,
				attributes: { 'ra_atr.device': 'server', 'ra_atr.page_count': 2 },
				events: [],
			},
		]);
	});

	it('is what it was a part of', async () => {
		await timed('read page', () => timed('get picture', async () => {}));
		expect(toldSpans().map(({ name, of }) => [name, of])).toEqual([
			['get picture', 'read page'],
			['read page', undefined],
		]);
	});

	it.each([
		['failed', 'busy', new EndpointError('busy', 'secret')],
		['failed', 'pictures', new ArchiveError('pictures', 'secret')],
		['failed', 'TypeError', new TypeError('secret')],
		['failed', 'unknown', 'secret'],
		// These are answers, and no failures.
		['none', undefined, new ArchiveError('none', 'secret')],
		['none', undefined, new ArchiveError('unknown', 'secret')],
		['none', undefined, new Refusal('secret')],
		['stopped', undefined, new DOMException('secret', 'AbortError')],
	])('is that it %s (%s), and never with which words', async (outcome, wrong, error) => {
		await expect(
			timed('find scan', () => Promise.reject(error), { known: { 'ra_atr.device': 'server' } }),
		).rejects.toBe(error);
		const told = toldSpans();
		expect(told).toMatchObject([
			{
				wrong,
				hasFailed: wrong !== undefined,
				attributes: { 'ra_atr.device': 'server', 'ra_atr.outcome': outcome },
			},
		]);
		expect(told[0]!.attributes['error.type']).toBe(wrong);
		expect(JSON.stringify(told)).not.toContain('secret');
	});
});
