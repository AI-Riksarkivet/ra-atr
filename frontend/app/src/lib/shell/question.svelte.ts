/** Asking back before something is lost. The dialog stands once, in the app's frame (Question.svelte). */
export interface Question {
	title: string;
	body: string;
	/** What is easily overlooked, and may change the answer. */
	warning?: string;
	/** What the button says that does it. */
	yes: string;
	/** It cannot be taken back. */
	destructive?: boolean;
}

class Asked {
	/** Kept when its dialog closes, which still shows it on the way out. */
	question = $state.raw<Question | null>(null);
	open = $state(false);
	#answer: (yes: boolean) => void = () => {};

	ask = (question: Question): Promise<boolean> => {
		this.answer(false);
		this.question = question;
		this.open = true;
		return new Promise((resolve) => (this.#answer = resolve));
	};

	answer(yes: boolean): void {
		this.open = false;
		this.#answer(yes);
	}
}

export const asked = new Asked();
export const { ask } = asked;
