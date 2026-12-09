// Reads a search from the query string of `/search`, and writes it back. A search has one URL: the load function
// writes the search that it read, and redirects when that is another URL than the one that was asked for. So a form,
// which sends every field it has, also the empty ones, and a link of the paging go to the same URL.
//
//   Parameter         Read as                                                  Written
//   q                 `text`, without the spaces around it                     when it has a character
//   sort              `best`, `newest` or `oldest`. Anything else is `best`    when it is not `best`
//   from, to          a date, with `dateOf()`. What is not a date is in        as yyyy-mm-dd
//                     `notDates`, and not in the search
//   status, repeated  `page`, `gone` and `redirect`, in that order. All        when there are one or two
//                     three are none
//   type, lang,       each value once, sorted                                  the same
//   repeated
//   prefix            `urlPrefix`, without the spaces around it. Left out      the same
//                     when `urlPrefixOf()` has no filter for it
//   page              a whole number from 1. Anything else is 1                when it is more than 1
//
// The parameters are written in the order of the table, and any other parameter is left out.
import { dateOf } from './format.ts';
import { type PageSummary, type SearchQuery, type Sort, navUrlsOf, urlPrefixOf } from '@navikt/navno-archive-client';

type Status = PageSummary['status'];

/** A search with every value that has a default written out, as `searchOf()` reads it from a URL. */
export type FullQuery = {
	text: string;
	sort: Sort;
	page: number;
	from?: string;
	to?: string;
	/** None when the search has no filter on the status, which is the same search as all three */
	statuses: Status[];
	types: string[];
	languages: string[];
	urlPrefix?: string;
};

/** What was typed in the fields of a period and is not a date, as it was typed, without the spaces around it. */
export type NotDates = { from?: string; to?: string };

const SORTS: readonly Sort[] = ['best', 'newest', 'oldest'];

const STATUSES: readonly Status[] = ['page', 'gone', 'redirect'];

// Returns the statuses of a filter in the order of `STATUSES`, each once, and none for all three, which is no filter.
//
// `statusFilterOf(['redirect', 'page', 'page', 'borte'])` → `['page', 'redirect']`
//
// `statusFilterOf(['gone', 'redirect', 'page'])` → `[]`
const statusFilterOf = (values: readonly string[]): Status[] => {
	const chosen = STATUSES.filter((status) => values.includes(status));
	return chosen.length === STATUSES.length ? [] : chosen;
};

// Returns each value once, without the empty ones, sorted.
//
// `valuesOf(['b', 'a', '', 'a'])` → `['a', 'b']`
const valuesOf = (values: readonly string[]): string[] => [...new Set(values.filter((value) => value !== ''))].sort();

// Reads the number of a page of hits: a whole number from 1, written with digits only. Anything else is 1.
//
// `pageNumberOf('3')` → `3`
//
// `pageNumberOf('0')`, `pageNumberOf('2.5')` and `pageNumberOf(null)` → `1`
const pageNumberOf = (value: string | null): number => {
	const number = /^\d+$/.test(value ?? '') ? Number(value) : 0;
	return Number.isSafeInteger(number) && number >= 1 ? number : 1;
};

// Returns the start of the URL of a search, without the spaces around it, or undefined when `urlPrefixOf()` has no
// filter for it on the origin of the archive.
//
// `prefixOf(' www.nav.no/no/ ')` → `'www.nav.no/no/'`
//
// `prefixOf('www.nav.no/')` → `undefined`
//
// `prefixOf('www.ekstern.dev.nav.no', 'https://www.ekstern.dev.nav.no')` → `undefined`
const prefixOf = (typed: string | undefined, siteOrigin?: string): string | undefined => {
	const text = typed?.trim() ?? '';
	return urlPrefixOf(text, siteOrigin) === undefined ? undefined : text;
};

/**
 * Reads a search from the query string of `/search`. What is typed for a date and is not a date is returned in
 * `notDates`, and is not in the search. A start of the URL that is the whole site on `siteOrigin`, the origin of the
 * URLs in the archive, is no filter, and is left out.
 *
 * @example
 * ```ts
 * searchOf(new URLSearchParams('q=%22rett+til%22+aap&sort=newest&from=1.1.2025&to=2025-06-30&status=gone&status=page&type=b&type=a&type=a&lang=nn&prefix=+www.nav.no%2Fno%2F&page=3'))
 * // { query: { text: '"rett til" aap', sort: 'newest', page: 3, statuses: ['page', 'gone'], types: ['a', 'b'],
 * //   languages: ['nn'], from: '2025-01-01', to: '2025-06-30', urlPrefix: 'www.nav.no/no/' }, notDates: {} }
 *
 * searchOf(new URLSearchParams('q=aap&from=31.02.2025&to=i+dag&sort=eldst&page=0&status=borte'))
 * // { query: { text: 'aap', sort: 'best', page: 1, statuses: [], types: [], languages: [] },
 * //   notDates: { from: '31.02.2025', to: 'i dag' } }
 *
 * searchOf(new URLSearchParams('prefix=www.ekstern.dev.nav.no'), 'https://www.ekstern.dev.nav.no').query.urlPrefix
 * // undefined
 * ```
 *
 * @param siteOrigin The origin of the URLs in the archive, `archive.siteOrigin`. `https://www.nav.no` when it is not
 * given.
 */
export const searchOf = (params: URLSearchParams, siteOrigin?: string): { query: FullQuery; notDates: NotDates } => {
	const sort = params.get('sort');
	const query: FullQuery = {
		text: (params.get('q') ?? '').trim(),
		sort: SORTS.find((known) => known === sort) ?? 'best',
		page: pageNumberOf(params.get('page')),
		statuses: statusFilterOf(params.getAll('status')),
		types: valuesOf(params.getAll('type')),
		languages: valuesOf(params.getAll('lang')),
	};
	const notDates: NotDates = {};
	for (const name of ['from', 'to'] as const) {
		const typed = (params.get(name) ?? '').trim();
		if (typed === '') continue;
		const date = dateOf(typed);
		if (date === undefined) notDates[name] = typed;
		else query[name] = date;
	}
	const urlPrefix = prefixOf(params.get('prefix') ?? undefined, siteOrigin);
	if (urlPrefix !== undefined) query.urlPrefix = urlPrefix;
	return { query, notDates };
};

/**
 * Tells whether a period ends before it starts: whether its last day is before its first day. Such a period is not
 * searched for. A period without one of the two days doesn't.
 *
 * @example
 * `endsBeforeStart({ from: '2026-11-20', to: '2026-11-10' })` → `true`
 *
 * `endsBeforeStart({ from: '2026-11-20', to: '2026-11-20' })` → `false`, and the same for `{ from: '2026-11-20' }`
 *
 * @param period The days as yyyy-mm-dd, as `searchOf()` reads them
 */
export const endsBeforeStart = ({ from, to }: { from?: string; to?: string }): boolean =>
	from !== undefined && to !== undefined && to < from;

/**
 * Writes the query string of a search, without `?`. A value that is the default is left out, and so is a start of the
 * URL that is no filter. A search that `searchOf()` reads from the query string is the same query string when it is
 * written again.
 *
 * @example
 * ```ts
 * queryStringOf({ text: '"rett til" aap', sort: 'newest', page: 3, from: '2025-01-01', to: '2025-06-30',
 *   statuses: ['gone', 'page'], types: ['b', 'a'], languages: ['nn'], urlPrefix: 'www.nav.no/no/' })
 * // 'q=%22rett+til%22+aap&sort=newest&from=2025-01-01&to=2025-06-30&status=page&status=gone&type=a&type=b&lang=nn&prefix=www.nav.no%2Fno%2F&page=3'
 *
 * queryStringOf({ text: ' ', sort: 'best', page: 1, statuses: ['page', 'gone', 'redirect'], urlPrefix: 'www.nav.no/' })
 * // ''
 * ```
 */
export const queryStringOf = (query: SearchQuery): string => {
	const params = new URLSearchParams();
	const text = query.text.trim();
	if (text !== '') params.set('q', text);
	if (query.sort !== undefined && query.sort !== 'best') params.set('sort', query.sort);
	// A date that `searchOf()` didn't read is written as yyyy-mm-dd too
	if (query.from !== undefined) params.set('from', dateOf(query.from) ?? query.from);
	if (query.to !== undefined) params.set('to', dateOf(query.to) ?? query.to);
	for (const status of statusFilterOf(query.statuses ?? [])) params.append('status', status);
	for (const type of valuesOf(query.types ?? [])) params.append('type', type);
	for (const language of valuesOf(query.languages ?? [])) params.append('lang', language);
	// Without the origin of the archive, as `filtersVersions()` in `findWording.ts`: `searchOf()` has left out a start of
	// the URL that is no filter on that origin
	const urlPrefix = prefixOf(query.urlPrefix);
	if (urlPrefix !== undefined) params.set('prefix', urlPrefix);
	if (query.page !== undefined && query.page > 1) params.set('page', String(query.page));
	return params.toString();
};

/**
 * Returns the URL of a search: `/search` with the query string of `queryStringOf()`.
 *
 * @example
 * `searchHref({ text: 'arbeidsevne', page: 2 })` → `'/search?q=arbeidsevne&page=2'`
 *
 * `searchHref({ text: '' })` → `'/search'`
 */
export const searchHref = (query: SearchQuery): string => {
	const queryString = queryStringOf(query);
	return queryString === '' ? '/search' : `/search?${queryString}`;
};

/**
 * Returns a search text without the spaces around it when it is a URL on nav.no or on `siteOrigin`, which opens the
 * page in place of a search. Such a text has no white space, has a `/`, and is read by `navUrlsOf()`. Undefined for
 * any other text, which is searched for as words.
 *
 * @example
 * `pastedUrlOf(' www.nav.no/aap ')` → `'www.nav.no/aap'`, and the same for `'nav.no/aap#hvem'` and `'/aap'`
 *
 * `pastedUrlOf('nav.no')` → `undefined`, and the same for `'aap'`, `'ja/nei'`, `'www.nav.no/aap og dagpenger'` and
 * `'https://example.com/aap'`
 *
 * `pastedUrlOf('https://www.ekstern.dev.nav.no/aap', 'https://www.ekstern.dev.nav.no')` → `'https://www.ekstern.dev.nav.no/aap'`
 *
 * @param siteOrigin The origin of the URLs in the archive, `archive.siteOrigin`. `https://www.nav.no` when it is not
 * given.
 */
export const pastedUrlOf = (text: string, siteOrigin?: string): string | undefined => {
	const trimmed = text.trim();
	if (/\s/u.test(trimmed) || !trimmed.includes('/')) return undefined;
	return navUrlsOf(trimmed, siteOrigin).length > 0 ? trimmed : undefined;
};

/**
 * Returns the URL of `/open`, which opens the page that had a URL on a date.
 *
 * @example
 * `openHref({ url: 'www.nav.no/aap', on: '2026-11-27' })` → `'/open?url=www.nav.no%2Faap&on=2026-11-27'`
 *
 * `openHref({ url: 'www.nav.no/aap' })` → `'/open?url=www.nav.no%2Faap'`
 */
export const openHref = ({ url, on }: { url: string; on?: string }): string => {
	const params = new URLSearchParams({ url });
	if (on !== undefined) params.set('on', on);
	return `/open?${params}`;
};
