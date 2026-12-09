<!--
	The filter "Language": a box for each language that the versions of the archive have, the most used first. A change
	of a box sends the form of the search at once, when the script has loaded.
-->
<script lang="ts">
	import type { Choice } from '../filterChoices.ts';
	import { checkedAs } from './fieldSync.ts';

	type Props = {
		/** The boxes, from `languageChoices()` */
		choices: Choice[];
		/** The id of the form of the search */
		form: string;
	};
	let { choices, form }: Props = $props();

	const submit = (event: Event & { currentTarget: HTMLInputElement }) => event.currentTarget.form?.requestSubmit();
</script>

<div class="filter">
	<h2>Language</h2>
	{#each choices as choice (choice.value)}
		<label class="filter-check">
			<input
				type="checkbox"
				name="lang"
				value={choice.value}
				checked={choice.checked}
				{form}
				onchange={submit}
				{@attach checkedAs(choice.checked)}
			/>
			<span>{choice.label}</span>
		</label>
	{/each}
</div>
