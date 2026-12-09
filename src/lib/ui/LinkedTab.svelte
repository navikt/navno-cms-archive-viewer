<!--
	The Linked from tab: the pages whose version on the date that is shown had a link to this page. Each row opens that
	page as it was on the same date.
-->
<script lang="ts">
	import { withoutScheme } from '../links.ts';
	import { pageNameOf } from '../pageName.ts';
	import { linkedIntro, linkedShownOf, linkedSince } from '../wording.ts';

	type Props = {
		/** How many pages linked to this page on the date */
		count: number;
		/** The first of those pages, with the URL and the title that each had then, the oldest link first */
		pages: { key: string; url: string; title?: string; since: string; unbroken: boolean }[];
		/** The date that the screen shows, as yyyy-mm-dd */
		date: string;
		/** Returns the URL that shows a page on the date */
		hrefOf: (key: string) => string;
	};
	let { count, pages, date, hrefOf }: Props = $props();

	const shownOf = $derived(linkedShownOf(pages.length, count));
</script>

<p class="tab-intro">{linkedIntro(count, date)}</p>
{#if pages.length > 0}
	<ul class="tab-rows">
		{#each pages as linking (linking.key)}
			<li>
				<a class="linked-row" href={hrefOf(linking.key)}>
					<span class="linked-name">{linking.title ? pageNameOf(linking.title) : withoutScheme(linking.url)}</span>
					<span class="mono muted">{withoutScheme(linking.url)}</span>
					<span class="muted">{linkedSince(linking)}</span>
				</a>
			</li>
		{/each}
	</ul>
{/if}
{#if shownOf}
	<p class="tab-foot">{shownOf}</p>
{/if}
