/** What the viewer says, in the language of the app that shows it. */
export interface ZoomWording {
	/** The name of the group of controls. */
	controls: string;
	level: string;
	out: string;
	in: string;
	/** Stands on its button, and what it does. */
	fit: string;
	fitAbout: string;
	/** What the button 1:1 does. */
	actual: string;
}

export interface StageWording {
	/** What kind of thing the stage is, for a screen reader: "image viewer". */
	viewer: string;
	/** The page's picture could not be shown; the reason follows it. */
	failed: string;
	fetching: string;
	opening: string;
	tryAgain: string;
	/** Beside the reason why the GPU was refused. */
	drawnWithGpu: string;
	/** The picture is larger than the GPU takes, and is drawn at `drawn` instead of `full` (`4000 × 3000`). */
	shownSmaller: (drawn: string, full: string) => string;
	zoom: ZoomWording;
}
