import { beforeEach, expect, it, vi } from 'vitest';

const { goto, here, library, order } = vi.hoisted(() => {
	/** What happens, in turn. */
	const order: string[] = [];
	return {
		goto: vi.fn(async (path: string) => void order.push(path)),
		/** Whether the person waits where they were. */
		here: { isStill: true },
		library: {
			volume: () => undefined,
			addExamples: vi.fn(async () => {
				order.push('examples');
				return { id: 'examples' };
			}),
		},
		order,
	};
});
vi.mock('$app/navigation', () => ({ goto }));
vi.mock('$app/paths', () => ({ resolve: (path: string) => path }));
vi.mock('#lib/library/library.svelte.ts', () => ({ library }));
vi.mock('#lib/start/still-here.ts', () => ({ staysHere: () => () => here.isStill }));
vi.mock('./Tour.svelte', () => ({ default: 'the box' }));

const { tour } = await import('./tour.svelte.ts');
const LETTER = '/viewer?volume=examples&page=1';

beforeEach(() => {
	tour.end();
	order.length = 0;
	here.isStill = true;
});

it('opens the letter, brought back where it was removed, and says what to do once it is there', async () => {
	goto.mockImplementationOnce(async (path) => {
		order.push(path);
		expect(tour.box).toBeNull();
	});
	await tour.begin();
	expect(order).toEqual(['examples', LETTER]);
	expect(tour.box).toBe('the box');
});

it('begins anew for a person who is on it already', async () => {
	await tour.begin();
	const again = tour.begin();
	expect(tour.box).toBeNull();
	await again;
	expect(tour.box).toBe('the box');
});

it('leaves a person alone who has gone on with something else meanwhile', async () => {
	here.isStill = false;
	await tour.begin();
	expect([order, tour.box]).toEqual([['examples'], null]);
});
