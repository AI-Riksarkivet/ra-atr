/** What a person is told while files are opened. */
import { toast } from '@ui-kit/core/toast';
import { t } from '#lib/i18n.svelte.ts';

/** What is there within so many milliseconds needs no notice that it is coming. */
const SOON = 400;

/** Do the work that opens this. Where it takes a while, that is said, with what the work itself says of how far it is. */
export async function whileOpening<T>(
	name: string,
	work: (say: (how: string) => void) => Promise<T>,
): Promise<T> {
	const id = `opening-${name}`;
	let description: string | undefined;
	let isShown = false;
	const show = () => {
		isShown = true;
		// Until it is done: else it goes after some seconds, and the work goes on unseen.
		toast.loading(t('add.opening', { name }), { id, description, duration: Infinity });
	};
	const soon = setTimeout(show, SOON);
	try {
		return await work((how) => {
			if (how === description) return;
			description = how;
			if (isShown) show();
		});
	} finally {
		clearTimeout(soon);
		toast.dismiss(id);
	}
}
