/**
 * Whether there is a newer version of the desktop app. A website is always the newest; an app stays as it was installed.
 * It asks GitHub, where its versions lie, once a day at most, and says nothing of the person. It fetches and installs
 * nothing: it tells, and leads to the page of that version.
 */
import { invoke } from '@tauri-apps/api/core';
import { toast } from '@ui-kit/core/toast';
import { count, flag, maybe, shape, text } from '#lib/as.ts';
import { t } from '#lib/i18n.svelte.ts';
import { keep, recallJson } from '#lib/kept.ts';
import { RELEASES, VERSION } from '#lib/version.ts';
import { BEHIND } from './notice-room.svelte.ts';

const KEY = 'ra-atr-newer';
/** https://docs.github.com/en/rest/releases/releases#get-the-latest-release: neither a draft nor one that is only tried. */
const LATEST = 'https://api.github.com/repos/AI-Riksarkivet/ra-atr/releases/latest';
const HOUR = 3_600_000;
const PATIENCE = 10_000;

interface Kept {
	/** The person does not want it. */
	isOff?: boolean | undefined;
	/** When GitHub answered last. */
	askedAt?: number | undefined;
	/** The newest version then. */
	found?: string | undefined;
	/** The last one that the person was told of. */
	told?: string | undefined;
}

const kept = shape<Kept>({
	isOff: maybe(flag),
	askedAt: maybe(count),
	found: maybe(text),
	told: maybe(text),
});

/** Its three numbers; null for what is no version. They are all that is taken of an answer, or of what was kept of one. */
function numbersOf(version: unknown): number[] | null {
	const found = typeof version === 'string' && /^(\d{1,5})\.(\d{1,5})\.(\d{1,5})$/.exec(version);
	return found ? found.slice(1).map(Number) : null;
}

/** Whether one comes after the other. */
function isLater(version: string, than: string): boolean {
	const [a, b] = [numbersOf(version), numbersOf(than)];
	const at = a?.findIndex((number, i) => number !== b?.[i]) ?? -1;
	return !!a && !!b && at >= 0 && a[at]! > b[at]!;
}

/** The page of a version, where its files are. */
export const pageOf = (version: string): string => `${RELEASES}/tag/v${version}`;

class Newer {
	#kept = $state.raw(this.#recall());

	/** The version that there is, where it is newer than this one. */
	get version(): string | null {
		const { found } = this.#kept;
		return this.isOn && found && isLater(found, VERSION) ? found : null;
	}

	get isOn(): boolean {
		return !this.#kept.isOff;
	}

	/** The person's word, which is kept. */
	set isOn(isOn: boolean) {
		this.#keep({ isOff: !isOn });
		void this.#look();
	}

	/** From the app's start to its end. */
	start(): void {
		void this.#look();
		// Some leave it open for weeks.
		setInterval(() => void this.#look(), HOUR);
	}

	/** Ask, if it is time for that, and tell the person what is new to them. */
	async #look(): Promise<void> {
		if (!this.isOn) return;
		if (this.#isDue()) await this.#ask();
		const { version } = this;
		if (!version || version === this.#kept.told) return;
		this.#keep({ told: version });
		toast(t('newer.title'), {
			id: 'newer',
			// It would cover the settings, which have the choice too.
			class: BEHIND,
			description: t('newer.app', { version, here: VERSION }),
			duration: Infinity,
			action: {
				label: t('newer.show'),
				onClick: () => void invoke('plugin:opener|open_url', { url: pageOf(version) }),
			},
		});
	}

	#isDue(): boolean {
		const since = Date.now() - (this.#kept.askedAt ?? 0);
		// The computer's clock may have been set back.
		return since < 0 || since >= 24 * HOUR;
	}

	async #ask(): Promise<void> {
		try {
			const answer = await fetch(LATEST, {
				credentials: 'omit',
				referrerPolicy: 'no-referrer',
				cache: 'no-store',
				signal: AbortSignal.timeout(PATIENCE),
			});
			const { tag_name: tag } = (await answer.json().catch(() => ({}))) as { tag_name?: unknown };
			const version = typeof tag === 'string' && tag.startsWith('v') ? tag.slice(1) : '';
			this.#keep({
				askedAt: Date.now(),
				...(numbersOf(version) && { found: version }),
			});
		} catch {
			// Without a network it is asked for later, and nobody has to know.
		}
	}

	#recall(): Kept {
		try {
			return kept(recallJson(KEY));
		} catch {
			return {};
		}
	}

	#keep(news: Kept): void {
		this.#kept = { ...this.#kept, ...news };
		keep(KEY, JSON.stringify(this.#kept));
	}
}

export const newer = new Newer();
