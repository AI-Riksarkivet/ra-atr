import { DiskFile, type AnyBlob } from '#lib/disk-file.ts';

/**
 * The pages of a file cannot be had: it is `gone` from the disk, or may not be read; it is `locked` with a password; it
 * is `broken` or something else than it says; it is no picture that the browser can draw (`noPicture`); or what reads
 * such files could not be fetched.
 */
export class PagesError extends Error {
	/** Its name, where it has one. */
	readonly file: string;

	constructor(
		readonly why: 'gone' | 'locked' | 'broken' | 'noPicture' | 'unreachable',
		file: AnyBlob,
		options?: ErrorOptions,
	) {
		super(why, options);
		this.name = 'PagesError';
		this.file = file instanceof File || file instanceof DiskFile ? file.name : '';
	}
}
