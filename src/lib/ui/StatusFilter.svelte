<!--
	The filter "The page today": a box for each of the three statuses that a page can have now. A change of a box sends
	the form of the search at once, when the script has loaded. Without it, the button "Search" sends it.
-->
<script lang="ts">
	import type { Choice } from '../filterChoices.ts';
	import { checkedAs } from './fieldSync.ts';

	type Props = {
		/** The three boxes, from `statusChoices()` */
		choices: Choice[];
		/** The id of the form of the search */
		form: string;
	};
	let { choices, form }: Props = $props();

	const submit = (event: Event & { currentTarget: HTMLInputElement }) => event.currentTarget.form?.requestSubmit();
</script>

<div class="filter">
	<h2>The page today</h2>
	{#each choices as choice (choice.value)}
		<label class="filter-check">
			<input
				type="checkbox"
				name="status"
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
