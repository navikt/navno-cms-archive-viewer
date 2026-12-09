// node:test's test() returns a promise the runner tracks itself
/* oxlint-disable typescript/no-floating-promises */
// Tests of the HTML of the start page and of the hits of a search, from the built app, against the OpenSearch on this
// machine. They store the archive of the tests of the search, `searchArchive.ts`, in four indices with the prefix
// `viewer-test-app-search-`, and delete them when they are done. A reader of the same indices gives each test what the
// screen has to show. `pnpm seed` has to have run first.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import {
	coverageCrumb,
	coverageLine,
	hitHref,
	hitSource,
	hitUrl,
	kindOf,
	matchCount,
	notADate,
	periodMessage,
	resultsHeading,
} from '#lib/findWording.ts';
import { languageLabel, typeLabel } from '#lib/labels.ts';
import { pageNameOf } from '#lib/pageName.ts';
import { PERIOD_FILTER, PERIOD_HEADINGS } from '#lib/periodFilter.ts';
import { queryStringOf, searchOf } from '#lib/searchUrl.ts';
import type { SearchHit } from '@navikt/navno-archive-client';
import { statusTag } from '#lib/wording.ts';
import { deleteArchive, storeArchive } from '../../opensearch/setUp.ts';
import { KEYS, searchDocuments } from '../../opensearch/searchArchive.ts';
import { countOf, inAttribute, startApp, textOf } from './startApp.ts';

const PREFIX = 'viewer-test-app-search-';

let app: Awaited<ReturnType<typeof startApp>>;

before(async () => {
	await storeArchive(PREFIX, searchDocuments());
	app = await startApp(PREFIX);
});

after(async () => {
	app.close();
	await deleteArchive(PREFIX);
});

// The HTML of a screen, after it is checked that the server answered 200
const htmlOf = async (path: string) => {
	const response = await app.get(path);
	assert.equal(response.status, 200, `the status of ${path}`);
	return response.text();
};

// Asserts that the HTML has each text
const assertHas = (html: string, ...texts: string[]) => {
	for (const text of texts) assert.ok(html.includes(text), `expected the HTML to have ${JSON.stringify(text)}`);
};

// The parts of each hit on screen 2, in their order, as text
const hitsOf = (html: string) =>
	[...html.matchAll(/<article class="hit">([\s\S]*?)<\/article>/g)].map(([, hit = '']) => ({
		href: /<h2><a href="([^"]+)">/.exec(hit)?.[1],
		title: textOf(/<h2>([\s\S]*?)<\/h2>/.exec(hit)?.[1] ?? ''),
		tag: /<span class="tag[^"]*">([\s\S]*?)<\/span>/.exec(hit)?.[1],
		line: textOf(/<p class="hit-line">([\s\S]*?)<\/p>/.exec(hit)?.[1] ?? ''),
		excerpt: /<p class="hit-excerpt">([\s\S]*?)<\/p>/.exec(hit)?.[1],
		source: textOf(/<p class="hit-source">([\s\S]*?)<\/p>/.exec(hit)?.[1] ?? ''),
	}));

// The `<input>` of a box of a filter, by the name and the value that the form sends
const boxOf = (html: string, name: string, value: string) =>
	new RegExp(`<input type="checkbox" name="${name}" value="${inAttribute(value)}"[^>]*>`).exec(html)?.[0];

// Whether a box of a filter is ticked
const isTicked = (html: string, name: string, value: string) => {
	const box = boxOf(html, name, value);
	assert.ok(box, `a box ${name}=${value}`);
	return /\schecked(="")?[\s/>]/.test(box);
};

// What a screen has to show for a search: the search that `searchOf()` reads from the query string, and its result
const expectedOf = async (queryString: string) => {
	const { query } = searchOf(new URLSearchParams(queryString));
	return { query, result: await app.archive.search(query) };
};

// The parts of a hit as screen 2 writes them
const expectedHit = (hit: SearchHit, search: string, count: string | undefined) => {
	const kind = kindOf(hit.type, hit.lang);
	return {
		href: inAttribute(hitHref(hit, search)),
		title: hit.title === undefined ? hitUrl(hit) : pageNameOf(hit.title),
		line: kind === undefined ? hitUrl(hit) : `${hitUrl(hit)} · ${kind}`,
		source: count === undefined ? hitSource(hit) : `${hitSource(hit)} ${count}`,
	};
};

describe('the start page', () => {
	test('has the search form, the form "Open a historical page", what the archive covers and the old CMS archive', async () => {
		const html = await htmlOf('/');
		const coverage = await app.archive.coverage();

		assert.equal(countOf(html, '<main'), 1);
		assertHas(
			html,
			'<title>CMS archive</title>',
			'The historical record of nav.no',
			'<h1>nav.no archive search</h1>',
			'<form class="search-form" method="get" action="/search" role="search">',
			'<label class="search-label" for="q">Search all pages by text</label>',
			'<input id="q" name="q" type="search" autocomplete="off" value=""/>',
			'<button class="dark-button" type="submit">Search</button>',
			'<form class="open-form" method="get" action="/open">',
			'<h2 class="open-heading">Open a historical page<!----></h2>',
			'<label for="url">The URL of the page on nav.no</label>',
			'<input id="url" name="url" type="text" inputmode="url" autocapitalize="off" autocomplete="off" spellcheck="false" required="" value=""/>',
			'<label for="on">On this date</label>',
			'<input id="on" name="on" type="text" placeholder="dd.mm.yyyy" autocomplete="off" value=""/>',
			'<button class="light-button" type="submit">Open</button>',
			'Works with previous and current URLs. Without a date the most current record is provided.',
			`<p>${coverageLine(coverage)}</p>`,
			'Looking for a page from 2006 to 2019? <a href="https://cms-arkiv.ansatt.nav.no/sbs" rel="external">Open the old CMS archive</a>'
		);
		assert.ok(coverage.from !== undefined);
		assertHas(html, `<span class="top-bar-crumb">${coverageCrumb(coverage)}</span>`);
		assert.equal(countOf(html, 'id="top-search"'), 0);
	});
});

describe('the hits of a search', () => {
	test('has the heading with the count, and each hit of the search in its order, with its parts', async () => {
		const html = await htmlOf('/search?q=s%C3%B8knadsfrist');
		const { query, result } = await expectedOf('q=s%C3%B8knadsfrist');
		const hits = hitsOf(html);

		assert.equal(countOf(html, '<main'), 1);
		assertHas(html, '<title>Search: “søknadsfrist” · CMS archive</title>');
		assertHas(html, `<h1>${resultsHeading(result.matchingPages, query)}</h1>`);
		assert.equal(hits.length, result.hits.length);
		assert.deepEqual(result.hits.map((hit) => hit.key).sort(), [KEYS.removed, KEYS.moved, KEYS.onSite].sort());
		for (const [index, hit] of result.hits.entries()) {
			const shown = hits[index];
			assert.ok(shown);
			const expected = expectedHit(hit, queryStringOf(query), matchCount(hit, query));
			assert.deepEqual(
				{ href: shown.href, title: shown.title, line: shown.line, source: shown.source },
				expected,
				`hit ${index + 1}`
			);
			assert.equal(textOf(shown.tag ?? ''), statusTag(hit.today!));
			assert.match(shown.excerpt ?? '', /<mark>søknadsfrist<\/mark>|<mark>Søknadsfrist<\/mark>/);
		}
		// A page on the site, one that is removed and one that redirects, the last with the URL it redirects to
		assert.deepEqual(
			result.hits.map((hit) => hit.today?.status ?? '').sort((a, b) => a.localeCompare(b)),
			['gone', 'page', 'redirect']
		);
		const redirect = hits[result.hits.findIndex((hit) => hit.today?.status === 'redirect')];
		assert.match(redirect?.line ?? '', / → /);
	});

	test('has the top bar of the search, with the link to the start page', async () => {
		const html = await htmlOf('/search?q=s%C3%B8knadsfrist');

		assertHas(
			html,
			'<span class="top-bar-crumb">Search</span>',
			'<a class="top-bar-link" href="/">Open a page by URL and date</a>',
			'<form class="search-form" id="search" method="get" action="/search" role="search" data-sveltekit-reset="false">',
			'<label class="visually-hidden" for="q">Search the text of every version</label>',
			'value="søknadsfrist"'
		);
	});

	test('ticks all three statuses, and has a box for each type and each language of the archive', async () => {
		const html = await htmlOf('/search?q=s%C3%B8knadsfrist');
		const values = await app.archive.filterValues();

		for (const status of ['page', 'gone', 'redirect']) {
			assert.ok(isTicked(html, 'status', status), status);
			// The boxes are outside the form of the search, and belong to it by its id
			assert.match(boxOf(html, 'status', status) ?? '', / form="search"/, status);
		}
		assert.ok(values.types.length > 1 && values.languages.length > 1);
		for (const type of values.types) {
			assert.equal(isTicked(html, 'type', type), false);
			assertHas(html, `${boxOf(html, 'type', type)} <span>${typeLabel(type)}</span>`);
		}
		for (const language of values.languages) {
			assert.equal(isTicked(html, 'lang', language), false);
			assertHas(html, `${boxOf(html, 'lang', language)} <span>${languageLabel(language)}</span>`);
		}
		// The archive of the tests has only types that the mockup draws, so it has no "Show all types"
		assert.ok(!html.includes('Show all types'));
		assertHas(html, '<aside class="filters" aria-label="Filters">', `<h2>${PERIOD_HEADINGS[PERIOD_FILTER]}</h2>`);
		assertHas(html, '<input id="prefix" name="prefix" type="text"', 'value="www.nav.no/"');
	});
});

describe('each filter and each sorting', () => {
	// Each search as `searchHref()` writes it, so that the app answers it with 200
	const SEARCHES = [
		'status=gone',
		'q=st%C3%B8nad&type=no.nav.navno%3Alarge-table',
		'q=st%C3%B8nad&lang=en',
		'q=st%C3%B8nad&prefix=www.nav.no%2Fno%2F',
		'q=periodeside&from=2026-11-10&to=2026-11-20',
		'q=kvartalstall',
		'q=kvartalstall&sort=newest',
		'q=kvartalstall&sort=oldest',
	];

	for (const queryString of SEARCHES) {
		test(`links the hits of ${queryString} in the order of the search`, async () => {
			const html = await htmlOf(`/search?${queryString}`);
			const { query, result } = await expectedOf(queryString);

			assert.ok(result.hits.length > 0);
			assert.deepEqual(
				hitsOf(html).map((hit) => hit.href),
				result.hits.map((hit) => inAttribute(hitHref(hit, queryStringOf(query))))
			);
		});
	}

	test('ticks the status, the type and the language of the search, and only those', async () => {
		const gone = await htmlOf('/search?status=gone');
		const table = await htmlOf('/search?q=st%C3%B8nad&type=no.nav.navno%3Alarge-table');
		const english = await htmlOf('/search?q=st%C3%B8nad&lang=en');

		assert.deepEqual(
			['page', 'gone', 'redirect'].map((status) => isTicked(gone, 'status', status)),
			[false, true, false]
		);
		assert.equal(isTicked(table, 'type', 'no.nav.navno:large-table'), true);
		assert.equal(isTicked(table, 'type', 'no.nav.navno:main-article'), false);
		assert.equal(isTicked(english, 'lang', 'en'), true);
		assert.equal(isTicked(english, 'lang', 'no'), false);
	});

	test('has the start of the URL, the period as dd.mm.yyyy, and the sorting in the controls', async () => {
		assertHas(await htmlOf('/search?q=st%C3%B8nad&prefix=www.nav.no%2Fno%2F'), 'value="www.nav.no/no/"');
		assertHas(
			await htmlOf('/search?q=periodeside&from=2026-11-10&to=2026-11-20'),
			'<input id="from" name="from" form="search" type="text" placeholder="dd.mm.yyyy" autocomplete="off" value="10.11.2026"/>',
			'<input id="to" name="to" form="search" type="text" placeholder="dd.mm.yyyy" autocomplete="off" value="20.11.2026"/>'
		);
		assertHas(await htmlOf('/search?q=kvartalstall&sort=newest'), '<option value="newest" selected="">');
		assertHas(await htmlOf('/search?q=kvartalstall'), '<option value="best" selected="">');
	});
});

describe('the paging', () => {
	test('has the hits of the second page, "Previous" to the first, and "Next" off', async () => {
		const html = await htmlOf('/search?q=kvartalstall&page=2');
		const paging = /<nav class="paging" aria-label="Pages of hits">([\s\S]*?)<\/nav>/.exec(html)?.[1] ?? '';

		assert.equal(hitsOf(html).length, 2);
		assertHas(
			paging,
			'<span class="paging-range">Hits 11–12 of 12</span>',
			'<a class="button" href="/search?q=kvartalstall">Previous</a>',
			'<span class="button button-off">Next</span>'
		);
	});

	test('has "Next" as a link and "Previous" off on the first page', async () => {
		const html = await htmlOf('/search?q=kvartalstall');

		assertHas(
			html,
			'<span class="paging-range">Hits 1–10 of 12</span>',
			'<span class="button button-off">Previous</span>',
			'<a class="button" href="/search?q=kvartalstall&amp;page=2">Next</a>'
		);
	});

	test('redirects a page after the last to the last', async () => {
		const response = await app.get('/search?q=kvartalstall&page=9');

		assert.equal(response.status, 307);
		assert.equal(response.headers.get('location'), '/search?q=kvartalstall&page=2');
	});
});

describe('a search without hits, a date that is not a date, and a URL', () => {
	test('has the heading, and no hit and no paging, for a word that no page has', async () => {
		const html = await htmlOf('/search?q=finnesikkeord');

		assertHas(html, '<h1>No page has “finnesikkeord” in any version</h1>');
		assert.equal(countOf(html, '<article'), 0);
		assert.equal(countOf(html, 'aria-label="Pages of hits"'), 0);
	});

	test('says that what was typed is not a date, keeps it in the field, and has no hit', async () => {
		const html = await htmlOf('/search?q=kvartalstall&from=31.02.2026');
		const message = notADate('31.02.2026');

		assertHas(
			html,
			`<h1 id="period-message">${message.heading}</h1>`,
			`<p id="period-text">${message.body}</p>`,
			'value="31.02.2026" aria-invalid="true" aria-describedby="period-message period-text"/>'
		);
		assert.equal(countOf(html, '<article'), 0);
		assert.equal(countOf(html, 'aria-invalid'), 1);
	});

	test('names both values when both fields are not dates, and describes each field by its own value', async () => {
		const html = await htmlOf('/search?q=arbeidsevne&from=31.02.2026&to=i+dag');
		const message = periodMessage({}, { from: '31.02.2026', to: 'i dag' });

		assertHas(
			html,
			`<h1 id="period-message">“31.02.2026” and “i dag” are not dates.</h1>`,
			`<p id="period-text">${message?.body}</p>`,
			`<span id="from-not-a-date" hidden="">${notADate('31.02.2026').heading}</span>`,
			`<span id="to-not-a-date" hidden="">${notADate('i dag').heading}</span>`,
			'value="31.02.2026" aria-invalid="true" aria-describedby="from-not-a-date period-text"/>',
			'value="i dag" aria-invalid="true" aria-describedby="to-not-a-date period-text"/>'
		);
		assert.equal(countOf(html, '<article'), 0);
	});

	test('says that a period ends before it starts, marks both fields, and runs no search', async () => {
		const html = await htmlOf('/search?q=arbeidsevne&from=2026-11-20&to=2026-11-10');

		assertHas(
			html,
			'<h1 id="period-message">The period ends before it starts.</h1>',
			'<p id="period-text">“From” is 20.11.2026, and “To” is 10.11.2026.</p>',
			'value="20.11.2026" aria-invalid="true" aria-describedby="period-message period-text"/>',
			'value="10.11.2026" aria-invalid="true" aria-describedby="period-message period-text"/>'
		);
		assert.equal(countOf(html, '<article'), 0);
		assert.equal(countOf(html, 'aria-label="Pages of hits"'), 0);
	});

	test('names a search whose text has no letter and no digit "Search" in the title of the tab', async () => {
		assertHas(await htmlOf('/search?q=---'), '<title>Search · CMS archive</title>');
	});

	test('sends a URL on nav.no to "Open a historical page"', async () => {
		const response = await app.get('/search?q=www.nav.no%2Futen-felt');

		assert.equal(response.status, 307);
		assert.equal(response.headers.get('location'), '/open?url=www.nav.no%2Futen-felt');
	});

	test('has a hit without a title with its URL as its title, and without an excerpt', async () => {
		const [hit] = hitsOf(await htmlOf('/search?prefix=www.nav.no%2Futen-felt'));

		assert.equal(hit?.title, 'www.nav.no/uten-felt');
		assert.equal(hit?.excerpt, undefined);
		// Without a type and a language, the line has the URL alone, without " · "
		assert.equal(hit?.line, 'www.nav.no/uten-felt');
	});

	test('has no count of the versions that match for a search without words and without a filter on the versions', async () => {
		const hits = hitsOf(await htmlOf('/search?status=gone'));
		const { query, result } = await expectedOf('status=gone');

		assert.ok(result.hits.length > 0);
		for (const hit of result.hits) assert.equal(matchCount(hit, query), undefined);
		assert.deepEqual(
			hits.map((hit) => hit.source),
			result.hits.map((hit) => hitSource(hit))
		);
	});
});
