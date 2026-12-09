<!--
	The bar at the top of every screen. What it has after "CMS archive" depends on the screen: a text after a "/" on the
	start page and on the hits of a search, and the search field on every other screen. The hits of a search also have
	the link to the start page, where a page is opened by its URL and a date.
-->
<script lang="ts">
	import Icon from './Icon.svelte';

	type Props = {
		/** The text after "CMS archive" and a "/". Nothing is drawn without it. */
		crumb?: string | undefined;
		/** True on the hits of a search: the link "Open a page by URL and date" at the right */
		openLink?: boolean;
		/** True on a screen that has no search field of its own */
		searchField?: boolean;
	};
	let { crumb, openLink = false, searchField = false }: Props = $props();
</script>

<header class="top-bar">
	<div class="top-bar-start">
		<a class="brand" href="/">
			<svg
				aria-hidden="true"
				width="22"
				height="22"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="1.8"
				stroke-linecap="round"
				stroke-linejoin="round"
			>
				<path d="M4 6h16v4H4z"></path><path d="M6 10v9h12v-9"></path><path d="M10 14h4"></path>
			</svg>
			CMS archive
		</a>
		{#if crumb !== undefined}
			<span class="top-bar-separator" aria-hidden="true">/</span>
			<span class="top-bar-crumb">{crumb}</span>
		{/if}
	</div>
	{#if searchField}
		<!-- A URL on nav.no that is typed here opens the page: `/search` sends it to `/open` -->
		<form class="top-search" method="get" action="/search" role="search">
			<label class="visually-hidden" for="top-search">Search the text, or paste a nav.no URL</label>
			<Icon name="search" size={18} />
			<input
				id="top-search"
				name="q"
				type="search"
				placeholder="Search the text, or paste a nav.no URL"
				autocomplete="off"
			/>
			<button class="visually-hidden" type="submit">Search</button>
		</form>
	{/if}
	{#if openLink}
		<a class="top-bar-link" href="/">Open a page by URL and date</a>
	{/if}
</header>
