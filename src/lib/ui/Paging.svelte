<!--
	The paging of the hits: which hits the page shows, and "Previous" and "Next" as links. Each is drawn off, as a
	`<span>`, when there is no such page. Under it, a note when the search has more hits than can be shown.
-->
<script lang="ts">
	type Props = {
		/** `hitsRange()` of the page */
		range: string;
		/** The URL of the page before, and of the page after. Undefined when there is none. */
		previous?: string | undefined;
		next?: string | undefined;
		/** `hitsNote()` of the search */
		note?: string | undefined;
	};
	let { range, previous, next, note }: Props = $props();
</script>

<nav class="paging" aria-label="Pages of hits">
	<span class="paging-range">{range}</span>
	<div class="paging-links">
		{#if previous === undefined}
			<span class="button button-off">Previous</span>
		{:else}
			<a class="button" href={previous}>Previous</a>
		{/if}
		{#if next === undefined}
			<span class="button button-off">Next</span>
		{:else}
			<a class="button" href={next}>Next</a>
		{/if}
	</div>
</nav>
{#if note !== undefined}<p class="paging-note">{note}</p>{/if}
