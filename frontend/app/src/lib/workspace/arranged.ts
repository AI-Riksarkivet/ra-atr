import type { Arrangement } from '@ra-atr/document';

const turns = (how: Arrangement): string =>
	[how.turn, ...((how.as === 'pages' && how.further) || [0, 0])].join();

/** What a person did with a scan, for the notice that tells them of it: most of all what it was made into. */
export function whatChanged(
	before: Arrangement,
	now: Arrangement,
): Arrangement['as'] | 'turned' | 'moved' {
	if (now.as !== before.as) return now.as;
	if (turns(now) !== turns(before)) return 'turned';
	return now.as === 'pages' ? 'moved' : now.as;
}
