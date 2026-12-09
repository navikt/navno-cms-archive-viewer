<!--
	Shown in place of a version that could not be loaded. The title and the history of the page stay around it. The field
	for a date in the history names the message, for what is not a date: see `+layout.svelte`.
-->
<script lang="ts">
	import { page } from '$app/state';
	import { entryProblemTitle, tabTitle } from '#lib/wording.ts';
	import Problem from '#lib/ui/Problem.svelte';

	const title = $derived(entryProblemTitle(page.status));
</script>

<svelte:head><title>{tabTitle(title)}</title></svelte:head>

<Problem as="panel" {title} message={page.error?.message ?? ''} messageId="entry-problem" />
