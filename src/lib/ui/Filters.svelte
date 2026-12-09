<!--
	The filters of screen 2, each on one line: remove a line to take a filter out. Every control names the form of the
	search with `form`, so that the hits and the paging are outside that form: see `SearchBox.svelte`.
-->
<script lang="ts">
	import { languageChoices, statusChoices, typeChoices } from '../filterChoices.ts';
	import type { FullQuery, NotDates } from '../searchUrl.ts';
	import type { FilterValues } from '@navikt/navno-archive-client';
	import LanguageFilter from './LanguageFilter.svelte';
	import PeriodFilter from './PeriodFilter.svelte';
	import StatusFilter from './StatusFilter.svelte';
	import TypeFilter from './TypeFilter.svelte';
	import UrlFilter from './UrlFilter.svelte';

	type Props = {
		query: FullQuery;
		/** What was typed for a date and is not a date */
		notDates: NotDates;
		/** The types and the languages of the archive, the most used first */
		values: FilterValues;
		/** The id of the form of the search */
		form: string;
		/** Which field of the period the search could not use */
		invalid: { from: boolean; to: boolean };
		/** For each field of the period, the ids of the message that says why the search could not use it */
		describedBy?: { from?: string | undefined; to?: string | undefined } | undefined;
	};
	let { query, notDates, values, form, invalid, describedBy }: Props = $props();

	const types = $derived(typeChoices(values.types, query.types));
	const languages = $derived(languageChoices(values.languages, query.languages));
</script>

<aside class="filters" aria-label="Filters">
	<PeriodFilter from={query.from ?? notDates.from} to={query.to ?? notDates.to} {invalid} {form} {describedBy} />
	<StatusFilter choices={statusChoices(query.statuses)} {form} />
	{#if types.drawn.length + types.others.length > 0}<TypeFilter choices={types} {form} />{/if}
	{#if languages.length > 0}<LanguageFilter choices={languages} {form} />{/if}
	<UrlFilter value={query.urlPrefix} {form} />
</aside>
