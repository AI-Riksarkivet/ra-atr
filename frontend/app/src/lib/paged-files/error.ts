/**
 * The pages of a file cannot be had: it is `locked` with a password, it is `broken` or something else than it says, or
 * what reads such files could not be fetched.
 */
export class PagesError extends Error {
	/** Its name, where it has one. */
	readonly file: string;

	constructor(
		readonly why: 'locked' | 'broken' | 'unreachable',
		file: Blob,
		options?: ErrorOptions,
	) {
		super(why, options);
		this.name = 'PagesError';
		this.file = file instanceof File ? file.name : '';
	}
}
