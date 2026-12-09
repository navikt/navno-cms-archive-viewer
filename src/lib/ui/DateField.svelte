<!--
	A label and a text field for a date, with the placeholder "dd.mm.yyyy". `dateOf()` reads what is typed: `27.11.2026`,
	`1.3.2020` and `2026-11-27`. A date from a URL, `2026-11-27`, is written in the field as `27.11.2026`, and what is not
	a date is written as it was typed, with `aria-invalid`.

	It is a text field, and not the date field of the browser, because the mockups draw it so and `dateOf()` reads what is
	typed in it. Every field for a date in the viewer is this component, so a change of the type is made here.

	What is passed as `children` is drawn on the same row, after the field: the buttons of the history.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { fieldDate } from '../format.ts';
	import { valueAs } from './fieldSync.ts';

	type Props = {
		/** The id of the field, which the label points to */
		id: string;
		/** The name of the parameter that the form sends the date in */
		name: string;
		label: string;
		/** A date as yyyy-mm-dd, or what was typed and is not a date */
		value?: string | undefined;
		/** True when `value` is not a date */
		invalid?: boolean;
		required?: boolean;
		/** The id of the form that the field belongs to, when the field is not inside it */
		form?: string | undefined;
		/**
		 * The ids of the message that says why the value is not a date, with a space between them, which a screen reader
		 * reads with the field
		 */
		describedBy?: string | undefined;
		children?: Snippet;
	};
	let { id, name, label, value, invalid = false, required = false, form, describedBy, children }: Props = $props();

	const shown = $derived(value === undefined ? '' : fieldDate(value));
</script>

<div class="field">
	<label for={id}>{label}</label>
	<div class="field-row">
		<input
			{id}
			{name}
			{form}
			type="text"
			placeholder="dd.mm.yyyy"
			autocomplete="off"
			value={shown}
			{@attach valueAs(shown)}
			{required}
			aria-invalid={invalid ? 'true' : undefined}
			aria-describedby={invalid ? describedBy : undefined}
		/>
		{@render children?.()}
	</div>
</div>
