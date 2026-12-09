<!--
	The form "Open a historical page": the URL of a page on nav.no and a date, sent with GET to `/open`. Its heading is an
	`<h2>` on the start page, and the `<h1>` of screen 3, which has what was typed in the fields.

	The URL is a text field and not the type `url`: a browser sends no `www.nav.no/aap` or `/aap` from that type, and
	`navUrlsOf()` reads both.
-->
<script lang="ts">
	import DateField from './DateField.svelte';

	type Props = {
		/** `h1` on screen 3, where the form is the heading of the screen */
		heading: 'h1' | 'h2';
		/** The URL as it was typed */
		url?: string;
		/** The date as it was typed: a date as yyyy-mm-dd is written as dd.mm.yyyy */
		on?: string | undefined;
		/** True when `on` is not a date */
		invalid?: boolean;
		/** The ids of the message that says why the date is not a date, with a space between them */
		describedBy?: string | undefined;
	};
	let { heading, url = '', on, invalid = false, describedBy }: Props = $props();
</script>

<form class="open-form" method="get" action="/open">
	<svelte:element this={heading} class="open-heading">Open a historical page</svelte:element>
	<div class="open-fields">
		<div class="field open-url">
			<label for="url">The URL of the page on nav.no</label>
			<input
				id="url"
				name="url"
				type="text"
				inputmode="url"
				autocapitalize="off"
				autocomplete="off"
				spellcheck="false"
				required
				value={url}
			/>
		</div>
		<div class="open-date">
			<DateField id="on" name="on" label="On this date" value={on} {invalid} {describedBy} />
		</div>
		<button class="light-button" type="submit">Open</button>
	</div>
	<p class="hint">Works with previous and current URLs. Without a date the most current record is provided.</p>
</form>
