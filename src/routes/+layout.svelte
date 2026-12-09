<!--
	What every screen has: the stylesheet and the bar at the top. The bar has what the screen draws in it: what the
	archive covers on the start page, "Search" and the link to the start page on the hits of a search, and the search
	field on every other screen.
-->
<script lang="ts">
	import '#lib/viewer.css';
	import { page } from '$app/state';
	import { coverageCrumb } from '#lib/findWording.ts';
	import TopBar from '#lib/ui/TopBar.svelte';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	// The route and not the data: `/open` has the coverage too, for the answer `never`, and draws the search field
	const route = $derived(page.route.id);
</script>

<div class="app">
	{#if route === '/'}
		<TopBar crumb={page.data.coverage === undefined ? undefined : coverageCrumb(page.data.coverage)} />
	{:else if route === '/search'}
		<TopBar crumb="Search" openLink />
	{:else}
		<TopBar searchField />
	{/if}
	{@render children()}
</div>
