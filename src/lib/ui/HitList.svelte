<!--
	The hits of a search, each one `<article class="hit">`: the title as a link to the version that the excerpt is from,
	what the page is on the site now, its URL with its type and its language, the excerpt with the words marked, and
	which version the excerpt is from, with how many versions match.
-->
<script lang="ts">
	import { hitHref, hitSource, hitUrl, kindOf, matchCount } from '../findWording.ts';
	import type { Part, SearchHit, SearchQuery } from '@navikt/navno-archive-client';
	import { pageNameOf } from '../pageName.ts';
	import StatusTag from './StatusTag.svelte';

	type Props = {
		hits: SearchHit[];
		query: SearchQuery;
		/** The query string of the search, which each link keeps for the breadcrumb of the page */
		search: string;
		/** True while another search is fetched */
		fetching?: boolean;
	};
	let { hits, query, search, fetching = false }: Props = $props();
</script>

{#snippet fragmentOf(fragment: Part[])}
	{#each fragment as part, at (at)}
		{#if part.marked}<mark>{part.text}</mark>{:else}{part.text}{/if}
	{/each}
{/snippet}

<div class="hits" class:hits-fetching={fetching} aria-busy={fetching}>
	{#each hits as hit (hit.key)}
		{@const kind = kindOf(hit.type, hit.lang)}
		{@const count = matchCount(hit, query)}
		<article class="hit">
			<div class="hit-head">
				<h2><a href={hitHref(hit, search)}>{hit.title === undefined ? hitUrl(hit) : pageNameOf(hit.title)}</a></h2>
				{#if hit.today}<StatusTag page={hit.today} />{/if}
			</div>
			<p class="hit-line"><span class="mono">{hitUrl(hit)}</span>{kind === undefined ? '' : ` · ${kind}`}</p>
			{#if hit.excerpt.length > 0}
				<!-- The parts of a fragment are written with no white space between them, and " … " between two fragments -->
				<p class="hit-excerpt">
					{#each hit.excerpt as fragment, index (index)}
						{#if index > 0}{' … '}{/if}{@render fragmentOf(fragment)}
					{/each}
				</p>
			{/if}
			<p class="hit-source">{hitSource(hit)}{count === undefined ? '' : ` ${count}`}</p>
		</article>
	{/each}
</div>
