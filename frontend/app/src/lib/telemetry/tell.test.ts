import { beforeEach, expect, it, vi } from 'vitest';

const { telemetry, said, takenAway } = vi.hoisted(() => ({
	telemetry: {
		to: null as string | null,
		isOn: false,
		isSettled: false,
		settled: Promise.resolve(),
	},
	takenAway: [] as string[],
	said: [] as [
		title: string,
		about: { id: string; action: { label: string; onClick(): void }; onDismiss(): void },
	][],
}));
vi.mock('./telemetry.svelte.ts', () => ({ telemetry }));
vi.mock('@ui-kit/core/toast', () => ({
	toast: Object.assign((...notice: (typeof said)[number]) => void said.push(notice), {
		dismiss: (id: string) => void takenAway.push(id),
	}),
}));
const { t } = await import('#lib/i18n.svelte.ts');
const { tellOfSharing } = await import('./tell.ts');

const to = 'atr.example';
/** What is kept of an answer. */
let answers: boolean[];
beforeEach(() => {
	said.length = 0;
	takenAway.length = 0;
	answers = [];
	telemetry.isSettled = false;
	telemetry.settled = new Promise(() => {});
	let isOn = false;
	Object.defineProperty(telemetry, 'isOn', {
		configurable: true,
		get: () => isOn,
		set(word: boolean) {
			answers.push(word);
			isOn = word;
			telemetry.isSettled = true;
		},
	});
	telemetry.to = to;
});
/** As whoever runs the app has it to begin with. */
const byDefault = (isOn: boolean) => {
	telemetry.isOn = isOn;
	telemetry.isSettled = false;
	answers.length = 0;
};

it('nobody is told where nobody wants to know, nor who has answered already', () => {
	telemetry.to = null;
	tellOfSharing();
	telemetry.to = to;
	telemetry.isSettled = true;
	tellOfSharing();
	expect(said).toEqual([]);
});

it.each([
	['is told that it is done, and can say no', true, 'sharing.told', 'sharing.stop', false],
	[
		'is asked where it is not done yet, and can say yes',
		false,
		'sharing.asked',
		'sharing.begin',
		true,
	],
] as const)('a person %s', (_, isOn, title, label, word) => {
	byDefault(isOn);
	tellOfSharing();
	const [[called, { action, onDismiss }]] = said;
	expect([called, action.label]).toEqual([t(title, { to }), t(label)]);
	action.onClick();
	// The notice goes away with the answer, which stands.
	onDismiss();
	expect(answers).toEqual([word]);
});

it.each([true, false])('closed without a word it stays as it is: %s', (isOn) => {
	byDefault(isOn);
	tellOfSharing();
	said[0][1].onDismiss();
	expect(answers).toEqual([isOn]);
	expect(telemetry.isSettled).toBe(true);
});

it('an answer elsewhere takes the notice away, and only that', async () => {
	const { promise, resolve } = Promise.withResolvers<void>();
	telemetry.settled = promise;
	byDefault(true);
	tellOfSharing();
	await Promise.resolve();
	expect(takenAway).toEqual([]);
	resolve();
	await promise;
	expect(takenAway).toEqual([said[0][1].id]);
});
