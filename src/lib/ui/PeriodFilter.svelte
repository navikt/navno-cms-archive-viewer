<!--
	The filter "On the site between": the fields "From" and "To", which apply with Enter. Its heading follows
	`PERIOD_FILTER`, which is the way the search reads the period, so that the screen says what the search does.
-->
<script lang="ts">
	import { PERIOD_FILTER, PERIOD_HEADINGS } from '../periodFilter.ts';
	import DateField from './DateField.svelte';

	type Props = {
		/** The first day as yyyy-mm-dd, or what was typed and is not a date */
		from?: string | undefined;
		/** The last day as yyyy-mm-dd, or what was typed and is not a date */
		to?: string | undefined;
		/**
		 * Which of the two the search could not use: what is not a date, or both days of a period that ends before it
		 * starts
		 */
		invalid: { from: boolean; to: boolean };
		/** The id of the form of the search */
		form: string;
		/** For each field, the ids of the message that says why the search could not use it, with spaces between them */
		describedBy?: { from?: string | undefined; to?: string | undefined } | undefined;
	};
	let { from, to, invalid, form, describedBy = {} }: Props = $props();
</script>

<div class="filter filter-period">
	<h2>{PERIOD_HEADINGS[PERIOD_FILTER]}</h2>
	<div class="period-fields">
		<DateField
			id="from"
			name="from"
			label="From"
			value={from}
			invalid={invalid.from}
			{form}
			describedBy={describedBy.from}
		/>
		<DateField id="to" name="to" label="To" value={to} invalid={invalid.to} {form} describedBy={describedBy.to} />
	</div>
</div>
