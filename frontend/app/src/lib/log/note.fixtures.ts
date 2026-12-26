/** For tests: what the app notes. */
import { onTestFinished } from 'vitest';
import { onNote, type Note } from './note.ts';

/** All that is noted until the test is over, as it comes. */
export function hearNotes(): Note[] {
	// What was noted before is for the first who listens, and none of this test's.
	onNote(() => {})();
	const heard: Note[] = [];
	onTestFinished(onNote((noted) => void heard.push(noted)));
	return heard;
}
