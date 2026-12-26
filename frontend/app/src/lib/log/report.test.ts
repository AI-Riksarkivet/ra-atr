import { describe, expect, it } from 'vitest';
import type { Note } from './note.ts';
import { detailsOf, issueAddress, lineOf, logText, reportText, titleOf } from './report.ts';
import type { Visit } from './visits.ts';

const at = new Date(2026, 11, 25, 12, 3, 11).getTime();
const read: Note = {
	at,
	level: 'info',
	name: 'page.read',
	what: 'A page was read',
	facts: { engine: 'Swemotron-HTR', on: 'card', of: 'page', outcome: 'read', lines: 33 },
	took: 2912,
};
const failed: Note = {
	at,
	level: 'error',
	name: 'engine.fail',
	what: 'What reads has failed',
	facts: { trouble: 'memory' },
	fault: { type: 'GpuMemoryFull', message: 'no room for "Kära"', stack: 'at f\nat g' },
};
const visit = (over: Partial<Visit> = {}): Visit => ({ id: 'a', from: at, notes: [read], ...over });

describe('a note in the log', () => {
	it('says what the sentence does not', () => {
		expect(detailsOf(read)).toBe('Swemotron-HTR, card, 33 lines, 2.9 s');
		expect(detailsOf({ ...read, facts: {}, steps: { download: 1200, session: 1712 } })).toBe(
			'2.9 s (download 1.2 s, session 1.7 s)',
		);
		expect(
			detailsOf({ ...read, facts: { pack: 'fast16', imageSeconds: 3.8 }, took: undefined }),
		).toBe('fast16, 3.8 s for the picture of a whole page');
		expect(detailsOf({ ...read, facts: undefined, took: undefined })).toBe('');
	});

	it('is a line, and what went wrong stands below it without what is the person’s', () => {
		expect(lineOf(read)).toBe(
			'12:03:11 info    A page was read · Swemotron-HTR, card, 33 lines, 2.9 s',
		);
		expect(lineOf({ ...failed, times: 3 })).toBe(
			[
				'12:03:11 error   What reads has failed · memory · 3 times',
				'    GpuMemoryFull: no room for "…"',
				'    at f',
				'    at g',
			].join('\n'),
		);
		expect(lineOf({ ...failed, facts: {}, fault: { type: 'Error', message: 'no' } })).toBe(
			'12:03:11 error   What reads has failed\n    Error: no',
		);
		expect(lineOf({ ...read, facts: undefined, took: undefined })).toBe(
			'12:03:11 info    A page was read',
		);
	});

	it('stands with those of its visit, the first visit first', () => {
		const before = visit({
			from: at - 86_400_000,
			notes: [],
			brokeOff: { what: 'load', engine: 'Tridis' },
		});
		const later = visit({ brokeOff: { what: 'read', engine: 'Tridis' } });
		expect(logText([visit()])).toBe(`— 2026-12-25 12:03 —\n${lineOf(read)}`);
		expect(logText([later, before])).toBe(
			[
				'— 2026-12-24 12:03 —',
				'It broke off while it started Tridis',
				'— 2026-12-25 12:03 —',
				lineOf(read),
				'It broke off while it read with Tridis',
			].join('\n'),
		);
	});
});

const here = [
	['ra-atr', '0.1.0'],
	['Browser', 'Chrome'],
] as const;

describe('a report', () => {
	it('has what the person says, where it was, and the log', () => {
		expect(reportText({ said: ' It hangs. \n', here, log: 'one `two` ```three' })).toBe(
			[
				'### What happened\n\nIt hangs.',
				'### Where\n\n- ra-atr: 0.1.0\n- Browser: Chrome',
				"### Log\n\n```text\none 'two' '''three\n```",
			].join('\n\n') + '\n',
		);
		expect(reportText({ said: ' ', here, log: '' })).toBe(
			'### Where\n\n- ra-atr: 0.1.0\n- Browser: Chrome\n',
		);
	});

	it('is called by the first line of what the person says, or by what went wrong last', () => {
		expect(titleOf(' It hangs.\nAlways.', [])).toBe('It hangs.');
		expect(titleOf('a'.repeat(100), [])).toBe(`${'a'.repeat(79)}…`);
		expect(titleOf('', [visit(), visit({ notes: [failed, read] })])).toBe('What reads has failed');
		expect(titleOf(' ', [visit()])).toBe('A problem');
	});
});

describe('the address of a new issue', () => {
	const page = 'https://a.example/issues/new';
	const lines = Array.from({ length: 200 }, (_, i) => `line ${i}: Å & ä`);
	const report = { said: 'It hangs.', here, log: lines.join('\n') };
	const bodyOf = (address: string) => new URL(address).searchParams.get('body')!;

	it('has all of the report where there is room for it', () => {
		const { address, isWhole } = issueAddress(page, 'It hangs', report, 100_000);
		expect(isWhole).toBe(true);
		expect(new URL(address).searchParams.get('title')).toBe('It hangs');
		expect(bodyOf(address)).toBe(reportText(report));
	});

	it('has as many of the last lines as there is room for, and says how many are missing', () => {
		const { address, isWhole } = issueAddress(page, 'It hangs', report, 6000);
		expect(isWhole).toBe(false);
		const { length } = encodeURIComponent(address);
		expect(length).toBeLessThanOrEqual(6000);
		// Another line would be too much.
		expect(length).toBeGreaterThan(6000 - 60);
		const log = bodyOf(address).split('```text\n')[1].split('\n```')[0].split('\n');
		expect(log.slice(1)).toEqual(lines.slice(-(log.length - 1)));
		expect(log[0]).toBe(`(… ${200 - (log.length - 1)} lines before)`);
	});

	it('goes without the log where there is no room for a line of it', () => {
		const said = 'a'.repeat(3000);
		const { address, isWhole } = issueAddress(page, 'It hangs', { ...report, said }, 3000);
		expect([bodyOf(address), isWhole]).toEqual([reportText({ ...report, said, log: '' }), false]);
	});
});
