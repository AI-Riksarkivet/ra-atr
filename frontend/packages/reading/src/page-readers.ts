/** The models that read whole pages. Others know them by their repositories, and people by their names. */
export const PAGE_READERS = {
	/** For handwriting. */
	'page-reader': { name: 'Swemotron-HTR', repo: 'Gabriel/diffu-nemotron-parse-htr' },
	/** For print. The other one was trained from it. */
	'print-reader': { name: 'Nemotron', repo: 'nvidia/Nemotron-3.5-Parse' },
} as const;

const withoutOwner = (repository: string): string => repository.split('/').at(-1)!.toLowerCase();

/** A model that is served from a folder or a file goes by where that lies, if nobody has given it a name. */
const IS_PATH = /^(?:[\\/.~]|[a-z]:\\)|\.gguf$/i;
const FILE_ENDING = /(?:-\d{5}-of-\d{5})?\.gguf$/i;

/**
 * What a model that a server has under `name` is called: by its own name, where it is one of these. A server has it
 * under the name of its repository, or under the one that our guide gives it.
 */
export const titleOf = (name: string): string =>
	Object.values(PAGE_READERS).find((reader) =>
		[reader.name, reader.repo].map(withoutOwner).includes(withoutOwner(name)),
	)?.name ??
	((IS_PATH.test(name) && name.split(/[\\/]/).at(-1)!.replace(FILE_ENDING, '')) || name);
