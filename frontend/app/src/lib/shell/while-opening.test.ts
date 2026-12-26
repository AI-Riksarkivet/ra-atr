import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const { loading, dismiss } = vi.hoisted(() => ({ loading: vi.fn(), dismiss: vi.fn() }));
vi.mock('@ui-kit/core/toast', () => ({ toast: { loading, dismiss } }));

const { whileOpening } = await import('./while-opening.ts');

beforeEach(() => {
	vi.clearAllMocks();
	vi.useFakeTimers();
});
afterEach(() => void vi.useRealTimers());

/** The notices, each with what it says beside the name. */
const said = () => loading.mock.calls.map(([title, about]) => [title, about.description]);

it('says nothing of what is there soon', async () => {
	const { promise, resolve } = Promise.withResolvers<string>();
	const opened = whileOpening('a.pdf', (say) => {
		say('1 of 2');
		return promise;
	});
	vi.advanceTimersByTime(300);
	resolve('a');
	expect(await opened).toBe('a');
	vi.advanceTimersByTime(5000);
	expect(loading).not.toHaveBeenCalled();
});

it('says what it is and how far, in one notice that goes when it is done', async () => {
	const { promise, resolve } = Promise.withResolvers<void>();
	let say!: (how: string) => void;
	const opened = whileOpening('a.pdf', (how) => {
		say = how;
		return promise;
	});
	say('1 of 3');
	vi.advanceTimersByTime(500);
	expect(said()).toEqual([['Opening a.pdf', '1 of 3']]);
	say('2 of 3');
	// It is said once.
	say('2 of 3');
	expect(said().slice(1)).toEqual([['Opening a.pdf', '2 of 3']]);
	expect(dismiss).not.toHaveBeenCalled();
	resolve();
	await opened;
	const ids = new Set(loading.mock.calls.map(([, { id }]) => id));
	expect([...ids]).toEqual([dismiss.mock.calls[0][0]]);
});

it('says that it goes on where there is nothing more to say', async () => {
	const opened = whileOpening('a.pdf', () => new Promise((done) => setTimeout(done, 9000)));
	vi.advanceTimersByTime(500);
	expect(said()).toEqual([['Opening a.pdf', undefined]]);
	expect(loading.mock.calls[0][1].duration).toBe(Infinity);
	vi.advanceTimersByTime(9000);
	await opened;
});

it('leaves no notice behind where it fails', async () => {
	const opened = whileOpening('a.pdf', () => {
		vi.advanceTimersByTime(500);
		return Promise.reject(new Error('no'));
	});
	await expect(opened).rejects.toThrow('no');
	expect(loading).toHaveBeenCalledOnce();
	expect(dismiss).toHaveBeenCalledOnce();
});
