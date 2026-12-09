<!--
	The middle panel: the bar with the date that the page is shown on, when the entry was in force, and the links to the
	entry before and after; and under it the archived page in a frame, or for a removal or a redirect, what was there.
-->
<script lang="ts">
	import type { Entry } from '@navikt/navno-archive-client';
	import Icon from './Icon.svelte';
	import NotOnSite from './NotOnSite.svelte';

	type Props = {
		entry: Entry;
		/** The heading of the bar, from `headingOf()` */
		heading: string;
		/** The line under the heading, from `periodOf()` */
		period: string;
		/** The URL of the HTML document of the entry, when it is a version */
		src: string;
		/** The URL that shows the entry before this one */
		older?: string | undefined;
		/** The URL that shows the entry after this one */
		newer?: string | undefined;
		/** True while another entry is being fetched */
		fetching?: boolean;
		/** The nearest version before a removal or a redirect, and the nearest version after it */
		around: { before?: Entry; after?: Entry };
		/** Returns the URL that shows an entry */
		hrefOf: (entry: Entry) => string;
		/** The date that the screen shows, as yyyy-mm-dd */
		date: string;
		/** The URL of the page that a redirect went to, when the archive has that page */
		targetHref?: string | undefined;
	};
	let { entry, heading, period, src, older, newer, fetching = false, around, hrefOf, date, targetHref }: Props =
		$props();
</script>

<section class="panel panel-page" aria-label="The archived page">
	<div class="shown" class:shown-removed={entry.status === 'gone'} aria-busy={fetching}>
		<div class="shown-text">
			<h2>{heading}</h2>
			<p>{period}</p>
		</div>
		<!-- Older and Newer keep the focus and the scroll position: see `data-sveltekit-reset` in History.svelte -->
		<div class="shown-buttons">
			{#if older}
				<a class="button button-older" href={older} data-sveltekit-reset="false"><Icon name="older" />Older</a>
			{:else}
				<span class="button button-older button-off"><Icon name="older" />Older</span>
			{/if}
			{#if newer}
				<a class="button button-newer" href={newer} data-sveltekit-reset="false">Newer<Icon name="newer" /></a>
			{:else}
				<span class="button button-newer button-off">Newer<Icon name="newer" /></span>
			{/if}
		</div>
	</div>

	{#if entry.status === 'page'}
		<!--
			A new frame is made for each version. When the `src` of a frame that is on the page is changed, the browser
			adds the change to the history of the tab, and Back then goes back in the frame and not on the page.

			The frame runs no script, sends no form and opens no window. It has the origin of the viewer, so the viewer
			can read the document in it.
		-->
		{#key src}
			<iframe class="frame" class:frame-fetching={fetching} title="The archived page" {src} sandbox="allow-same-origin"></iframe>
		{/key}
	{:else}
		<NotOnSite {entry} {around} {hrefOf} {date} {targetHref} />
	{/if}
</section>
