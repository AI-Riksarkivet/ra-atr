import { describe, expect, it } from 'vitest';
import type { Note } from '#lib/log/note.ts';
import { Restraint, signalsOf } from './signals.ts';

const at = 1_000_000;
const read: Note = {
	at,
	level: 'info',
	name: 'page.read',
	what: 'A page was read',
	facts: { engine: 'Swemotron-HTR', on: 'card', of: 'page', outcome: 'read', lines: 33 },
	took: 2900,
};
const known = {
	'ra_atr.engine': 'Swemotron-HTR',
	'ra_atr.device': 'card',
	'ra_atr.read.of': 'page',
	'ra_atr.outcome': 'read',
	'ra_atr.line_count': 33,
};

describe('work', () => {
	it('is a span from its beginning to its end, and says all there is to say of it', () => {
		expect(signalsOf(read)).toEqual({
			span: { name: 'read page', from: at - 2900, to: at, attributes: known },
		});
	});

	it('says how long each step took, in seconds', () => {
		const start: Note = {
			...read,
			name: 'engine.start',
			facts: { engine: 'Tridis', on: 'processor', pack: 'fast16', imageSeconds: 3.8 },
			steps: { download: 1200, session: 1700 },
		};
		expect(signalsOf(start).span).toMatchObject({
			name: 'start model',
			attributes: {
				'ra_atr.engine': 'Tridis',
				'ra_atr.device': 'processor',
				'ra_atr.model.pack': 'fast16',
				'ra_atr.model.image_time': 3.8,
				'ra_atr.step.download': 1.2,
				'ra_atr.step.session': 1.7,
			},
		});
	});

	it('that failed says with which kind of error, and what happened is told beside it', () => {
		const fault = {
			type: 'TypeError',
			message: 'x is undefined',
			stack: 'at read (/_app/a.js:1:2)',
		};
		const { span, happening } = signalsOf({ ...read, level: 'warning', fault });
		expect(span).toMatchObject({
			error: 'TypeError',
			attributes: { ...known, 'error.type': 'TypeError' },
		});
		expect(happening).toEqual({
			name: 'ra_atr.page.read',
			at,
			level: 'warning',
			what: 'A page was read',
			attributes: {
				...known,
				'exception.type': 'TypeError',
				'exception.message': 'x is undefined',
				'exception.stacktrace': 'at read (/_app/a.js:1:2)',
			},
		});
	});

	it('that was done only in part has not failed', () => {
		const inPart: Note = {
			...read,
			level: 'warning',
			facts: { ...read.facts, outcome: 'incomplete' },
		};
		const { span, happening } = signalsOf(inPart);
		expect(span?.attributes['ra_atr.outcome']).toBe('incomplete');
		expect([span?.error, happening]).toEqual([undefined, undefined]);
	});

	it('says rather what was wrong than what the error was called', () => {
		const { span, happening } = signalsOf({
			...read,
			level: 'warning',
			facts: { of: 'page', trouble: 'busy' },
			fault: { type: 'Error', message: '503' },
		});
		expect([span?.error, span?.attributes['error.type']]).toEqual(['busy', 'busy']);
		expect(happening?.attributes).toMatchObject({
			'error.type': 'busy',
			'exception.type': 'Error',
		});
	});

	it('that came to nothing by what a person asked for has not failed', () => {
		const none: Note = {
			...read,
			name: 'archive.open',
			facts: { outcome: 'none' },
			fault: { type: 'ArchiveError', message: 'There is none: "A9999999"' },
		};
		const { span, happening } = signalsOf(none);
		expect(span).toEqual({
			name: 'open archive volume',
			from: at - 2900,
			to: at,
			attributes: { 'ra_atr.outcome': 'none' },
		});
		expect(happening?.attributes['exception.type']).toBe('ArchiveError');
	});

	it.each([
		['archive.open', { outcome: 'opened' }, 'open archive volume'],
		['files.open', { files: 2, pages: 3 }, 'open files'],
		['page.read', { of: 'region' }, 'read region'],
		['volume.export', { format: 'alto', missing: 1 }, 'export pages'],
		['volume.save', { kind: 'files' }, 'save volume'],
	] as const)('of %s has a name of its own', (name, facts, called) => {
		expect(signalsOf({ ...read, name, facts }).span?.name).toBe(called);
	});
});

describe('what happened at one moment', () => {
	it('is no work: it has no beginning', () => {
		const opened: Note = {
			at,
			level: 'info',
			name: 'app.open',
			what: 'The app was opened',
			facts: { version: '0.1.0', in: 'browser' },
		};
		// Which version that is, and where, is said of the whole visit.
		expect(signalsOf(opened)).toEqual({
			happening: { name: 'ra_atr.app.open', at, level: 'info', what: opened.what, attributes: {} },
		});
	});

	it('is what a work has to say that does not know how long it took', () => {
		const { span, happening } = signalsOf({ ...read, took: undefined });
		expect(span).toBeUndefined();
		expect(happening?.attributes).toEqual(known);
	});

	it('is what took its time and is no work that is followed', () => {
		const kept: Note = { ...read, name: 'model.keep', facts: { worker: 'PDF', trouble: 'memory' } };
		expect(signalsOf(kept)).toMatchObject({
			happening: {
				name: 'ra_atr.model.keep',
				attributes: { 'ra_atr.worker': 'PDF', 'error.type': 'memory' },
			},
		});
		expect(signalsOf(kept)).not.toHaveProperty('span');
	});

	it('names no file and no address that an error speaks of', () => {
		const message = 'Failed to fetch https://gpu.example.org/v1/models for "Svea hovrätt 1789.pdf"';
		const { happening } = signalsOf({
			...read,
			took: undefined,
			fault: { type: 'TypeError', message, stack: 'at a (https://my.site/_app/b.js:1:2)' },
		});
		expect(JSON.stringify(happening)).not.toMatch(/example|Svea|my\.site/);
		expect(happening?.attributes['exception.stacktrace']).toBe('at a (/_app/b.js:1:2)');
	});
});

it('a fact that is not known to be harmless does not leave', () => {
	const facts = { ...read.facts, title: 'Domböcker' } as Note['facts'];
	expect(JSON.stringify(signalsOf({ ...read, facts }))).not.toContain('Domböcker');
});

describe('trouble that comes many times a second', () => {
	it('is told of twenty times a minute, and how much was left out with the next', () => {
		const restraint = new Restraint();
		const said = Array.from({ length: 300 }, (_, i) => restraint.next(at + i * 100));
		expect(said.filter((each) => each !== null)).toEqual(Array(20).fill(0));
		expect(restraint.next(at + 59_999)).toBeNull();
		expect(restraint.next(at + 60_000)).toBe(281);
		expect(restraint.next(at + 60_001)).toBe(0);
	});
});
