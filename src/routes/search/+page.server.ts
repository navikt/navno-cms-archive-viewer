import { redirect } from '@sveltejs/kit';
import { HITS_PER_PAGE } from '@navikt/navno-archive-client';
import { endsBeforeStart, openHref, pastedUrlOf, searchHref, searchOf } from '#lib/searchUrl.ts';
import type { PageServerLoad } from './$types';

// Loads screen 2: the search in the query string, one page of its hits, and the types and the languages of the
// filters. A search has one URL: any other URL that means the same search is answered with 307 to it. A form sends
// every field it has, also the empty ones, so a search that a form sends is shortened once.
export const load: PageServerLoad = async ({ url, locals }) => {
	// The origin of the URLs in the archive decides which URLs are on the site: the whole site is no filter, and a URL
	// on it in the search field opens the page
	const { siteOrigin } = locals.archive;
	const { query, notDates } = searchOf(url.searchParams, siteOrigin);

	// A URL on nav.no in the search field opens the page: as words, a URL finds nothing
	const pasted = pastedUrlOf(query.text, siteOrigin);
	if (pasted !== undefined) redirect(307, openHref({ url: pasted }));

	// With what is not a date, the URL is kept as it is, so that the field shows what was typed, and no search is run:
	// a count for the search without that date would not be the count of the search in the form
	const hasNotDates = notDates.from !== undefined || notDates.to !== undefined;
	const href = searchHref(query);
	if (!hasNotDates && href !== url.pathname + url.search) redirect(307, href);

	// A period that ends before it starts is not searched for either: the screen says so, as for what is not a date
	const searched = !hasNotDates && !endsBeforeStart(query);
	const [values, result] = await Promise.all([
		locals.archive.filterValues(),
		searched ? locals.archive.search(query) : undefined,
	]);
	if (!result) return { query, notDates, values };

	// A page of hits after the last one, as when the archive has changed since the link was made
	if (result.page > result.lastPage) redirect(307, searchHref({ ...query, page: result.lastPage }));

	return {
		query,
		notDates,
		values,
		result,
		// The number of the first hit of the page, from 1
		first: (result.page - 1) * HITS_PER_PAGE + 1,
		// How many hits the pages that can be asked for have: OpenSearch returns the first 10 000 hits and no more
		reachable: result.lastPage * HITS_PER_PAGE,
	};
};
