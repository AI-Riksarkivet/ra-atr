/** What there is to say of a server that is away, a download that broke off, or the archive without its pictures. */
import { getLocale, t } from '#lib/i18n.svelte.ts';
import type { Absence } from './absence.svelte.ts';
import { engine } from './engine.svelte.ts';
import { reading } from './reading.svelte.ts';

const WHYS = ['busy', 'network', 'closed', 'answer', 'claudeAway'] as const;

type Why = (typeof WHYS)[number] | 'unreachable' | 'pictures';

export interface Away {
	why: Why;
	absence: Absence | null;
	/** What is away, and since when. */
	title: string;
	/** That it is tried again by itself. */
	about: string;
}

export function awayInWords(isOfPictures: boolean): Away {
	const absence = isOfPictures ? reading.picturesAway : engine.absence;
	const why = isOfPictures
		? 'pictures'
		: (WHYS.find((why) => why === engine.failure?.trouble) ?? 'unreachable');
	return {
		why,
		absence,
		title: t(`away.${why}`, { time: timeOf(absence) }),
		about: t(doneFor(why)),
	};
}

function doneFor(why: Why) {
	if (why === 'pictures') return 'away.pictures.reading';
	if (why === 'network') return 'away.network.do';
	return reading.busy ? 'away.reading' : 'away.idle';
}

function timeOf(absence: Absence | null): string {
	// Told anew with each try: by then it may be another day.
	void absence?.isTried;
	const since = new Date(absence?.since ?? Date.now());
	const isToday = since.toDateString() === new Date().toDateString();
	const said = since.toLocaleString(getLocale(), {
		...(!isToday && { dateStyle: 'medium' }),
		timeStyle: 'short',
	});
	// "7:33" and "PM" stay on one line.
	return said.replace(/ (?=[AP]M$)/, '\u00a0');
}
