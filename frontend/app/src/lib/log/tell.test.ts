/** What a person is told of by a notice: a fault that nobody had foreseen, and a visit that broke off. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Doing } from './visits.ts';

const { said, dismissed, updated, log } = vi.hoisted(() => {
	const said: [kind: string, title: string, about: Record<string, unknown>][] = [];
	return {
		said,
		dismissed: [] as string[],
		updated: { check: vi.fn(async () => false) },
		log: { brokenOff: vi.fn(async (): Promise<Doing | null> => null) },
	};
});
vi.mock('$app/state', () => ({ updated }));
vi.mock('@ui-kit/core/toast', () => {
	const say = (kind: string) => (title: string, about: Record<string, unknown>) =>
		said.push([kind, title, about]);
	const dismiss = (id: string) => dismissed.push(id);
	return { toast: { error: say('error'), warning: say('warning'), dismiss } };
});
vi.mock('./log.svelte.ts', () => ({ log }));

const { t } = await import('#lib/i18n.svelte.ts');
const { engineDialog } = await import('#lib/shell/engine-dialog.svelte.ts');
const { logSheet } = await import('./log-sheet.svelte.ts');
const { hearNotes } = await import('./note.fixtures.ts');
const { tellBrokenOff } = await import('./tell-broken-off.ts');
const { faultSeen, tellFault } = await import('./tell-fault.ts');

const note = (name: Parameters<typeof tellFault>[0]['name']) =>
	tellFault({ at: 1, level: 'error', name, what: '' });
const press = (about: Record<string, unknown>) =>
	(about.action as { onClick: () => void }).onClick();

beforeEach(() => {
	said.length = 0;
	logSheet.open = engineDialog.open = false;
	updated.check.mockReset().mockResolvedValue(false);
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	return () => vi.unstubAllGlobals();
});

describe('a fault that nobody had foreseen', () => {
	it('is told once however often it comes, and leads to the log', async () => {
		await note('app.fault');
		await note('app.fault');
		const [[kind, title, about], [, , again]] = said;
		expect([kind, title, about.description]).toEqual(['error', t('fault.title'), t('fault.about')]);
		expect(again.id).toBe(about.id);
		press(about);
		expect(logSheet.open).toBe(true);
	});

	it('is not told to a person who looks at the log, and its notice goes when they do', async () => {
		logSheet.open = true;
		await note('app.fault');
		expect(said).toEqual([]);
		faultSeen();
		expect(dismissed).toEqual(['fault']);
	});

	it('is not told where the app says it in another way', async () => {
		await note('engine.fail');
		await note('worker.fault');
		await note('app.page');
		expect(said).toEqual([]);
	});

	it('in a part of the app that did not come is of the network', async () => {
		await note('app.part');
		expect(said).toMatchObject([['error', t('part.title'), { description: t('part.about') }]]);
	});

	it('or of a newer version, which the person can load', async () => {
		const reload = vi.fn();
		vi.stubGlobal('location', { reload });
		updated.check.mockResolvedValue(true);
		await note('app.part');
		expect(said).toMatchObject([['warning', t('newer.title'), { duration: Infinity }]]);
		press(said[0][2]);
		expect(reload).toHaveBeenCalledOnce();
	});

	it('is told all the same where nobody knows of a newer version', async () => {
		updated.check.mockRejectedValue(new Error('no network'));
		await note('app.part');
		expect(said.map(([, title]) => title)).toEqual([t('part.title')]);
		// Of another fault it is not asked.
		updated.check.mockClear();
		await note('app.fault');
		expect(updated.check).not.toHaveBeenCalled();
	});
});

describe('a visit that broke off', () => {
	it('is told with what it was busy with, and leads to the choice of another', async () => {
		log.brokenOff.mockResolvedValue({ what: 'load', engine: 'Tridis' });
		const notes = hearNotes();
		await tellBrokenOff();
		const [[kind, title, about]] = said;
		expect([kind, title]).toEqual(['warning', t('broke.title')]);
		expect(about.description).toBe(t('broke.load', { engine: 'Tridis' }));
		expect(notes).toMatchObject([
			{ name: 'app.break', facts: { while: 'load', engine: 'Tridis' } },
		]);
		press(about);
		expect(engineDialog.open).toBe(true);
	});

	it('is not told where there was none', async () => {
		log.brokenOff.mockResolvedValue(null);
		const notes = hearNotes();
		await tellBrokenOff();
		expect([said, notes]).toEqual([[], []]);
	});
});
