<!--
	"Sort by", next to the heading of screen 2. A change sends the form of the search at once, when the script has
	loaded. Without it, the button "Search" sends it.
-->
<script lang="ts">
	import type { Sort } from '@navikt/navno-archive-client';
	import { valueAs } from './fieldSync.ts';

	type Props = {
		value: Sort;
		/** The id of the form of the search */
		form: string;
	};
	let { value, form }: Props = $props();

	const submit = (event: Event & { currentTarget: HTMLSelectElement }) => event.currentTarget.form?.requestSubmit();
</script>

<div class="sort">
	<label for="sort">Sort by</label>
	<select id="sort" name="sort" {form} onchange={submit} {@attach valueAs(value)}>
		<option value="best" selected={value === 'best'}>Best match</option>
		<option value="newest" selected={value === 'newest'}>Newest change first</option>
		<option value="oldest" selected={value === 'oldest'}>Oldest change first</option>
	</select>
</div>
