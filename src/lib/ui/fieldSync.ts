// Attachments that write what the URL has into a field or a box after each navigation to the hits of a search.
//
// Svelte sets the `value` or the `checked` of a control only when the value that it is given changes. The user changes
// the control itself, so the two can differ. Example: the user unticks the last of the three boxes of "The page today".
// The search then has no status, which is every status, and the box is given `checked` true again, as it was given
// before the user unticked it: Svelte doesn't set it, and the box stays unticked. An attachment is made anew each time
// the data of the screen changes, and sets the control each time.
import type { Attachment } from 'svelte/attachments';

/**
 * Returns an attachment that sets the value of a field or a `<select>`, when it differs. A field whose value is the
 * same is not set, so the caret stays where it is.
 *
 * @example
 * `<input {@attach valueAs('aap')} />` gives the field the value `aap` each time the attachment is made.
 */
export const valueAs =
	(value: string): Attachment<HTMLInputElement | HTMLSelectElement> =>
	(control) => {
		if (control.value !== value) control.value = value;
	};

/**
 * Returns an attachment that ticks a box, or unticks it.
 *
 * @example
 * `<input type="checkbox" {@attach checkedAs(true)} />` ticks the box each time the attachment is made.
 */
export const checkedAs =
	(checked: boolean): Attachment<HTMLInputElement> =>
	(box) => {
		box.checked = checked;
	};
