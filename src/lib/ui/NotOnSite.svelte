<!--
	What is shown in the place of the archived page for a removal or a redirect: why there is no page, and links to the
	nearest versions, or to the page that the URL redirected to. A redirect to the URL of the page itself has no other page
	to link to.
-->
<script lang="ts">
	import type { Entry } from '@navikt/navno-archive-client';
	import { redirectsToItself } from '../history.ts';
	import { withoutScheme } from '../links.ts';
	import {
		inForceShort,
		notFoundText,
		openTargetText,
		redirectHeading,
		redirectText,
		SELF_REDIRECT_TEXT,
		selfRedirectHeading,
	} from '../wording.ts';

	type Props = {
		/** A removal or a redirect */
		entry: Entry;
		/** The nearest version before the entry, and the nearest version after it, as `pagesAround()` returns them */
		around: { before?: Entry; after?: Entry };
		/** Returns the URL that shows an entry */
		hrefOf: (entry: Entry) => string;
		/** The date that the screen shows, as yyyy-mm-dd */
		date: string;
		/** The URL of the page that the URL redirected to, on the same date, when the archive has that page */
		targetHref?: string | undefined;
	};
	let { entry, around, hrefOf, date, targetHref }: Props = $props();

	// The ingester stores a redirect without a `location` header as a redirect to the page itself
	const target = $derived(entry.location ?? entry.url);
</script>

<div class="not-on-site">
	{#if entry.status === 'gone'}
		<h2>There is no page to show for this date</h2>
		<p>{notFoundText(entry, around)}</p>
		{#if around.before || around.after}
			<div class="not-on-site-links">
				{#if around.before}
					<a class="two-line-link" href={hrefOf(around.before)}>
						<span>The last version before it was removed</span>
						<span>{inForceShort(around.before)}</span>
					</a>
				{/if}
				{#if around.after}
					<a class="two-line-link" href={hrefOf(around.after)}>
						<span>The first version after</span>
						<span>{inForceShort(around.after)}</span>
					</a>
				{/if}
			</div>
		{/if}
	{:else if redirectsToItself(entry)}
		<h2>{selfRedirectHeading(entry)}</h2>
		<p>{SELF_REDIRECT_TEXT}</p>
		{#if around.before}
			<div class="not-on-site-links">
				<a class="button" href={hrefOf(around.before)}>The last version before the redirect</a>
			</div>
		{/if}
	{:else}
		<h2>{redirectHeading(entry)} <span class="mono">{withoutScheme(target)}</span></h2>
		<p>{redirectText(targetHref !== undefined, date)}</p>
		{#if targetHref || around.before}
			<div class="not-on-site-links">
				{#if targetHref}
					<a class="dark-link" href={targetHref}>{openTargetText(date)}</a>
				{/if}
				{#if around.before}
					<a class="button" href={hrefOf(around.before)}>The last version before the redirect</a>
				{/if}
			</div>
		{/if}
	{/if}
</div>
