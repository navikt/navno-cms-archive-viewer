<!--
	Screen 2, the hits of a search: the search field, the heading with the count, "Sort by", the filters, the hits and
	the paging. Every control of the search names the form `search`, and a change of a box or of the sorting sends it.
	The hits and the paging are outside the form, so that their links don't keep the focus: see `SearchBox.svelte`.
-->
<script lang="ts">
	import { navigating } from '$app/state';
	import { hitsNote, hitsRange, notADate, periodMessage, resultsHeading, searchLabel } from '#lib/findWording.ts';
	import { endsBeforeStart, queryStringOf, searchHref } from '#lib/searchUrl.ts';
	import { tabTitle } from '#lib/wording.ts';
	import Filters from '#lib/ui/Filters.svelte';
	import HitList from '#lib/ui/HitList.svelte';
	import Paging from '#lib/ui/Paging.svelte';
	import SearchBox from '#lib/ui/SearchBox.svelte';
	import SortSelect from '#lib/ui/SortSelect.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const FORM = 'search';
	// The ids of the heading and of the text of the message for a period that was not searched for, which each field
	// that the search could not use names
	const MESSAGE = 'period-message';
	const MESSAGE_TEXT = 'period-text';

	// The message for what was typed for a date and is not a date, or for a period that ends before it starts. No
	// search was run for it.
	const message = $derived(periodMessage(data.query, data.notDates));
	const bothNotDates = $derived(data.notDates.from !== undefined && data.notDates.to !== undefined);
	const invalid = $derived({
		from: data.notDates.from !== undefined || endsBeforeStart(data.query),
		to: data.notDates.to !== undefined || endsBeforeStart(data.query),
	});
	// The ids that describe each field that the search could not use. The heading names the value of a field, unless
	// both are not dates: then each field has a sentence of its own, with its own value, which is not shown.
	const describedBy = $derived({
		from: invalid.from ? `${bothNotDates ? 'from-not-a-date' : MESSAGE} ${MESSAGE_TEXT}` : undefined,
		to: invalid.to ? `${bothNotDates ? 'to-not-a-date' : MESSAGE} ${MESSAGE_TEXT}` : undefined,
	});
	// A page of hits, with the number of its first hit and how many hits the pages of hits can show
	const hits = $derived(
		'result' in data && data.result !== undefined && data.first !== undefined && data.reachable !== undefined
			? { result: data.result, first: data.first, reachable: data.reachable }
			: undefined
	);
	const result = $derived(hits?.result);
	// True while SvelteKit fetches another search, or another page of hits
	const fetching = $derived(navigating.to?.url.pathname === '/search');
</script>

<svelte:head><title>{tabTitle(searchLabel(data.query.text))}</title></svelte:head>

<main class="results-screen">
	<div class="results-column">
		<SearchBox
			formId={FORM}
			label="Search the text of every version"
			showLabel={false}
			value={data.query.text}
			keepFocus
		/>
		<div class="results-head">
			{#if message !== undefined}
				<div class="results-heading">
					<h1 id={MESSAGE}>{message.heading}</h1>
					<p id={MESSAGE_TEXT}>{message.body}</p>
					{#if data.notDates.from !== undefined && data.notDates.to !== undefined}
						<!-- Not shown, as the heading has both values. A screen reader reads each with its field: an element that
							`aria-describedby` names is read also when it is hidden. -->
						<span id="from-not-a-date" hidden>{notADate(data.notDates.from).heading}</span>
						<span id="to-not-a-date" hidden>{notADate(data.notDates.to).heading}</span>
					{/if}
				</div>
			{:else if result}
				<h1>{resultsHeading(result.matchingPages, data.query)}</h1>
			{/if}
			<SortSelect value={data.query.sort} form={FORM} />
		</div>
		<div class="results-body">
			<Filters
				query={data.query}
				notDates={data.notDates}
				values={data.values}
				form={FORM}
				{invalid}
				{describedBy}
			/>
			{#if hits && hits.result.hits.length > 0}
				{@const { result, first, reachable } = hits}
				<div class="results">
					<HitList hits={result.hits} query={data.query} search={queryStringOf(data.query)} {fetching} />
					<Paging
						range={hitsRange({ first, shown: result.hits.length, total: result.matchingPages })}
						previous={result.page > 1 ? searchHref({ ...data.query, page: result.page - 1 }) : undefined}
						next={result.page < result.lastPage ? searchHref({ ...data.query, page: result.page + 1 }) : undefined}
						note={hitsNote(result.matchingPages, reachable)}
					/>
				</div>
			{/if}
		</div>
	</div>
</main>
