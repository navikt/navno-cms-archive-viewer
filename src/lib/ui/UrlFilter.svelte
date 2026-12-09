<!--
	The filter "URL starts with": a field in the monospaced font, which applies with Enter. It has `www.nav.no/` when the
	search has no such filter, as drawn: that value is no filter.
-->
<script lang="ts">
	import { valueAs } from './fieldSync.ts';

	type Props = {
		/** The start of the URL of the search, as it was typed */
		value?: string | undefined;
		/** The id of the form of the search */
		form: string;
	};
	let { value, form }: Props = $props();
</script>

<div class="filter filter-url">
	<label for="prefix">URL starts with</label>
	<input
		id="prefix"
		name="prefix"
		type="text"
		autocapitalize="off"
		autocomplete="off"
		spellcheck="false"
		value={value ?? 'www.nav.no/'}
		{@attach valueAs(value ?? 'www.nav.no/')}
		{form}
	/>
</div>
