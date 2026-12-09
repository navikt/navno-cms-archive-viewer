<!--
	The filter "Type of content": a box for each type of content that the versions of the archive have. The four that the
	mockup draws are first, and the others are behind "Show all types". A change of a box sends the form of the search at
	once, when the script has loaded.
-->
<script lang="ts">
	import type { Choice } from '../filterChoices.ts';
	import { checkedAs } from './fieldSync.ts';

	type Props = {
		/** The boxes, from `typeChoices()` */
		choices: { drawn: Choice[]; others: Choice[] };
		/** The id of the form of the search */
		form: string;
	};
	let { choices, form }: Props = $props();

	const submit = (event: Event & { currentTarget: HTMLInputElement }) => event.currentTarget.form?.requestSubmit();
	// The other types are shown when the user opened them, or when one of them is ticked
	const othersTicked = $derived(choices.others.some((choice) => choice.checked));
	let openedByUser = $state(false);
</script>

{#snippet box(choice: Choice)}
	<label class="filter-check">
		<input
			type="checkbox"
			name="type"
			value={choice.value}
			checked={choice.checked}
			{form}
			onchange={submit}
			{@attach checkedAs(choice.checked)}
		/>
		<span>{choice.label}</span>
	</label>
{/snippet}

<div class="filter">
	<h2>Type of content</h2>
	{#each choices.drawn as choice (choice.value)}
		{@render box(choice)}
	{/each}
	{#if choices.others.length > 0}
		<details
			class="filter-more"
			open={openedByUser || othersTicked}
			ontoggle={(event) => (openedByUser = event.currentTarget.open)}
		>
			<summary>Show all types</summary>
			{#each choices.others as choice (choice.value)}
				{@render box(choice)}
			{/each}
		</details>
	{/if}
</div>
