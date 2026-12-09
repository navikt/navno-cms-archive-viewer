<!-- Shown for a URL that is no route, and when the page of a key could not be loaded. -->
<script lang="ts">
	import { page } from '$app/state';
	import { tabTitle } from '#lib/wording.ts';
	import Problem from '#lib/ui/Problem.svelte';

	const title = $derived(page.status === 404 ? 'Not in the archive' : 'The archive could not be read');
</script>

<svelte:head><title>{tabTitle(title)}</title></svelte:head>

<Problem {title} message={page.error?.message ?? ''} />
