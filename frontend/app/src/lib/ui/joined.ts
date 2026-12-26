/**
 * The class of what holds controls that are joined into one: the inner corners are square, neighbours share an edge, and
 * the one that has the keyboard stands above them. Adapted from Baby UI's `button-group`
 * (https://github.com/kanakkholwal/baby-ui, Apache-2.0; see THIRD_PARTY.md).
 */
export const JOINED =
	'flex w-fit shrink-0 items-stretch *:focus-visible:relative *:focus-visible:z-10 [&>*:not(:first-child)]:rounded-l-none [&>*:not(:first-child)]:border-l-0 [&>*:not(:last-child)]:rounded-r-none';
