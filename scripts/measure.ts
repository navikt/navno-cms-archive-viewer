// Measures the functions of the reader of the archive against the OpenSearch on this machine.
//
// The script gives `createArchive()` a `fetch` of its own, which passes each request on and records its path, the
// size of its body, the time until the answer was read, and the `took` of the answer. For each call of a function it
// prints one line, and one line for each request of the call. Each call is run once, and then five more times: a line
// has the time of the first run, and the median of the five.
//
//   pnpm measure                       on the local archive that `pnpm seed` made. Only reads.
//   pnpm measure --scale               on a made-up archive of 17 000 pages, which is stored, measured and deleted
//   pnpm measure --scale --pages 2000  on a made-up archive of 2 000 pages
//   pnpm measure --scale --long-every 30   every 30th page has 300 versions, and not every 800th
//   pnpm measure --scale --keep        leaves the made-up archive in OpenSearch when the script is done
//
// The made-up archive is `scripts/scaleArchive.ts`, in two indices that start with `viewer-scale-`. A run with
// `--scale` that finds them stored with the same numbers measures on them without storing them again. Without `--keep`
// they are deleted when the script is done, also when it fails. The script clears the caches of those two indices
// before the first run of each call, so that the first time is without what OpenSearch has kept from the runs before.
// It never clears a cache of the archive itself.
import { parseArgs } from 'node:util';
import {
	createArchive,
	type Archive,
	type SearchQuery,
	type SearchResult,
	SEARCH_FILTER_PATH,
	searchBody,
	parseSearchText,
} from '@navikt/navno-archive-client';
import { KEYS } from '../test/sampleArchive.ts';
import {
	deleteScaleArchive,
	isScaleArchiveStored,
	keysWithStatus,
	newestSnapshotIdsAt,
	pagesChangedBetween,
	pagesInGroup,
	pagesLinkingBefore,
	pagesOnSiteBetween,
	SCALE_LINKED_KEY,
	SCALE_LINKED_URL,
	SCALE_PAGES_INDEX,
	SCALE_PREFIX,
	SCALE_SNAPSHOTS_INDEX,
	scaleArchive,
	scaleOpenSearchFromEnv,
	snapshotsWithLink,
	storeScaleArchive,
	versionsChangedBetween,
	type ScaleArchive,
	type ScaleOpenSearch,
} from './scaleArchive.ts';

// The longest line that the script prints, so that its output can be recorded in the README
const LINE_WIDTH = 120;

// Prints a line, split at spaces into lines of at most 120 characters. A line after the first has the indent of the
// first, and two spaces more.
//
// `print('Every one of the 24 calls was answered. …')` with 150 characters prints two lines: the first 120 characters
// or fewer, up to a space, and the rest after two spaces
const print = (line = '') => {
	const indent = `${/^ */u.exec(line)?.[0] ?? ''}  `;
	const lines: string[] = [];
	let rest = line;
	while (rest.length > LINE_WIDTH) {
		const space = rest.lastIndexOf(' ', LINE_WIDTH);
		if (space <= indent.length) break;
		lines.push(rest.slice(0, space));
		rest = `${indent}${rest.slice(space + 1)}`;
	}
	lines.push(rest);
	process.stderr.write(`${lines.join('\n')}\n`);
};

// How many times a call is run after its first run. The line has the median of these.
const REPEATS = 5;

// The period of the measurement, 1 January to 30 June 2025, as the times in Norway that it starts and ends at. Written
// out here, and not computed with `startOfDay()` of the viewer, so that the true answers are written apart from it.
const PERIOD = { from: '2025-01-01', to: '2025-06-30' };
const PERIOD_START = '2024-12-31T23:00:00.000Z';
const PERIOD_END = '2025-06-30T22:00:00.000Z';

// The end of 1 December 2026 in Norway, which Linked from is measured for on the made-up archive
const LINKED_BEFORE = '2026-12-01T23:00:00.000Z';

/** One request that a call sent, as the recording `fetch` saw it. */
type RequestRecord = {
	method: string;
	path: string;
	/** The body of the request, read as JSON */
	body?: unknown;
	bodyBytes: number;
	/** From the request until the whole answer was read */
	ms: number;
	/** What OpenSearch reports as `took`. The answer of `_mget`, and of a read of one document, has none. */
	took?: number;
	answer?: unknown;
};

let records: RequestRecord[] = [];

// Sends a request, and records it in `records`, in the order the requests were sent
const recordingFetch: typeof fetch = async (input, init) => {
	const url = new URL(input instanceof Request ? input.url : input);
	const bodyText = typeof init?.body === 'string' ? init.body : '';
	const record: RequestRecord = {
		method: init?.method ?? 'GET',
		path: `${url.pathname}${url.search}`,
		...(bodyText === '' ? {} : { body: JSON.parse(bodyText) as unknown }),
		bodyBytes: Buffer.byteLength(bodyText),
		ms: 0,
	};
	records.push(record);
	const started = performance.now();
	const response = await fetch(input, init);
	const text = await response.text();
	record.ms = performance.now() - started;
	try {
		record.answer = JSON.parse(text) as unknown;
	} catch {
		record.answer = undefined;
	}
	const { took } = (record.answer ?? {}) as { took?: unknown };
	if (typeof took === 'number') record.took = took;
	return new Response(text, { status: response.status, statusText: response.statusText, headers: response.headers });
};

// Reads a value at a path of keys in an answer, or undefined
const at = (value: unknown, ...keys: string[]): unknown =>
	keys.reduce<unknown>(
		(part, key) => (part !== null && typeof part === 'object' ? (part as Record<string, unknown>)[key] : undefined),
		value
	);

const asList = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

// The kind of a request of the reader, from its body
//
// `kindOf({ path: '/ingestion-pages-v1/_search?…', body: { aggs: { keys: … } } })` → `'keys'`
//
// The two requests of `linkedFrom()` have `aggs.pages.aggs.newest`, as the request for the ids of a period has. The
// first asks for `links.href`, and the second has a `terms` filter on `key`:
// `kindOf({ path: '/ingestion-snapshots-v1/_search', body: { query: { bool: { filter: [{ terms: { key: […] } }, …] } }, aggs: { pages: { aggs: { newest: … } } } } })`
// → `'linked-newest'`
const kindOf = (record: RequestRecord) => {
	if (record.path.startsWith('/_mget')) return 'mget';
	if (at(record.body, 'aggs', 'keys') !== undefined) return 'keys';
	if (JSON.stringify(record.body ?? {}).includes('"links.href"')) return 'linked';
	if (
		at(record.body, 'aggs', 'pages', 'aggs', 'newest') !== undefined &&
		asList(at(record.body, 'query', 'bool', 'filter')).some((clause) => at(clause, 'terms', 'key') !== undefined)
	) {
		return 'linked-newest';
	}
	if (at(record.body, 'aggs', 'pages', 'aggs', 'newest') !== undefined) return 'ids';
	// The request for the versions that match on the pages of a page of hits
	if (at(record.body, 'aggs', 'matching') !== undefined) return 'versions';
	if (at(record.body, 'collapse') !== undefined) return 'search';
	return 'other';
};

// The keys of the status request, from its answer
const keysIn = (record: RequestRecord) =>
	asList(at(record.answer, 'aggregations', 'keys', 'buckets')).map((bucket) => String(at(bucket, 'key')));

// The ids of the newest snapshots, from the answer of that request
const idsIn = (record: RequestRecord) =>
	asList(at(record.answer, 'aggregations', 'pages', 'buckets')).map(
		(bucket) => `${String(at(bucket, 'key'))}:${String(at(bucket, 'newest', 'value'))}`
	);

// Writes the path of a request short: the index without its prefix and version, and what is asked of it
//
// `shortPath('/viewer-scale-ingestion-pages-v1/_search?filter_path=took')` → `'pages _search'`
const shortPath = (path: string) =>
	(path.split('?')[0] ?? '')
		.replace(/^\//u, '')
		.replace(SCALE_PREFIX, '')
		.replace(/^ingestion-([a-z]+)-v1/u, '$1')
		.replace(/\/_doc\/.*$/u, '/_doc')
		.replace('/', ' ');

// What the answer of one request returned, in a few words
const returnedBy = (record: RequestRecord) => {
	const kind = kindOf(record);
	if (kind === 'keys') return `${keysIn(record).length} keys`;
	if (kind === 'ids') return `${idsIn(record).length} ids`;
	if (kind === 'linked' || kind === 'linked-newest') {
		return `${asList(at(record.answer, 'aggregations', 'pages', 'buckets')).length} pages`;
	}
	if (kind === 'mget') {
		const docs = asList(at(record.answer, 'docs'));
		return `${docs.filter((doc) => at(doc, 'found') === true).length} of ${docs.length} found`;
	}
	if (kind === 'versions') return `${asList(at(record.answer, 'aggregations', 'matching', 'buckets')).length} pages`;
	const hits = at(record.answer, 'hits', 'hits');
	if (Array.isArray(hits)) return `${hits.length} hits`;
	const buckets = at(record.answer, 'aggregations', 'pages', 'buckets');
	if (Array.isArray(buckets)) return `${buckets.length} keys`;
	// The latest check of each URL that the pages of a round were last seen at, of `coverage()`
	const urlBuckets = at(record.answer, 'aggregations', 'urls', 'buckets');
	if (Array.isArray(urlBuckets)) return `checks of ${urlBuckets.length} URLs`;
	return record.path.includes('/_doc/') ? 'a document' : '';
};

const kB = (bytes: number) => (bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(bytes < 10_240 ? 1 : 0)} kB`);

const median = (values: number[]) => {
	const sorted = values.toSorted((a, b) => a - b);
	return sorted[Math.floor(sorted.length / 2)] ?? 0;
};

// The sum of the times that the requests reported, or undefined when none of them reported one: a read of one document
// and `_mget` report none
//
// `sumOfTook([3, undefined, 4])` → `7`, and `sumOfTook([undefined])` → `undefined`
const sumOfTook = (values: (number | undefined)[]) => {
	const reported = values.filter((value) => value !== undefined);
	return reported.length === 0 ? undefined : reported.reduce((total, value) => total + value, 0);
};

// The median of the values that are there, or undefined when none is
const medianOf = (values: (number | undefined)[]) => {
	const reported = values.filter((value) => value !== undefined);
	return reported.length === 0 ? undefined : median(reported);
};

// A cell of a number of milliseconds, or a dash when there is none
const msCell = (value: number | undefined, width: number) =>
	(value === undefined ? '-' : String(Math.round(value))).padStart(width);

// Writes one line of the table: what, requests, returned, took (first, median), call (first, median), exact
const row = (cells: {
	what: string;
	requests?: string;
	returned?: string;
	took?: [number | undefined, number | undefined];
	call?: [number | undefined, number | undefined];
	exact?: string;
}) =>
	[
		cells.what.slice(0, 40).padEnd(40),
		(cells.requests ?? '').padStart(4),
		'  ',
		(cells.returned ?? '').slice(0, 22).padEnd(22),
		cells.took ? `${msCell(cells.took[0], 6)}${msCell(cells.took[1], 6)}` : ' '.repeat(12),
		cells.call ? `${msCell(cells.call[0], 7)}${msCell(cells.call[1], 7)}` : ' '.repeat(14),
		cells.exact ? `  ${cells.exact}` : '',
	]
		.join('')
		.trimEnd();

// Prints the two lines above the table, in the columns of `row()`
const printHeader = () => {
	print(
		`${'What'.padEnd(40)}${'Req'.padStart(4)}  ${'Returned'.padEnd(22)}${'took ms'.padStart(12)}${'call ms'.padStart(14)}  Exact`
	);
	print(`${' '.repeat(68)}${'1st'.padStart(6)}${'med'.padStart(6)}${'1st'.padStart(7)}${'med'.padStart(7)}`);
};

/** Whether what a call returned is the true answer, and the words that say so. */
type Check = { exact: boolean; text: string };

// `checkCount(170, 170)` → `{ exact: true, text: 'yes, 170' }`, and `checkCount(169, 170)` → `{ exact: false, text: 'no: 169, true 170' }`
const checkCount = (found: number, truth: number): Check =>
	found === truth ? { exact: true, text: `yes, ${truth}` } : { exact: false, text: `no: ${found}, true ${truth}` };

// Whether two lists have the same values, each once
const checkSame = (found: string[], truth: string[]): Check => {
	const foundSet = new Set(found);
	const same =
		found.length === truth.length && foundSet.size === found.length && truth.every((value) => foundSet.has(value));
	return same
		? { exact: true, text: `yes, ${truth.length}` }
		: { exact: false, text: `no: ${found.length}, true ${truth.length}` };
};

/** What a measured call gave. */
type Measured<Result> = {
	what: string;
	/** Undefined when the call threw */
	result?: Result;
	failed?: string;
	firstMs?: number;
	medianMs?: number;
	/** The requests of the first run */
	requests: RequestRecord[];
	/** Whether every check of the call and of its requests was exact. Undefined when nothing was checked. */
	exact?: boolean;
};

type Call<Result> = {
	what: string;
	call: () => Promise<Result>;
	/** What the call returned, in a few words */
	returned: (result: Result) => string;
	/** Compares the result with the true answer */
	check?: (result: Result, requests: RequestRecord[]) => Check;
	/** Compares the answer of one request with the true answer */
	checkRequest?: (request: RequestRecord) => Check | undefined;
};

// Runs a call once and returns what it gave, with the requests it sent and its time
const runOnce = async <Result>(call: () => Promise<Result>) => {
	records = [];
	const started = performance.now();
	const result = await call();
	return { result, ms: performance.now() - started, requests: records };
};

/**
 * Runs a call once, and then five more times, and prints a line for the call and a line for each request of its first
 * run. Before the first run, `beforeFirstRun` clears the caches of the made-up archive.
 */
const measure = async <Result>(
	{ what, call, returned, check, checkRequest }: Call<Result>,
	beforeFirstRun: () => Promise<void>
): Promise<Measured<Result>> => {
	await beforeFirstRun();
	let first;
	try {
		first = await runOnce(call);
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		print(row({ what, requests: String(records.length), exact: `failed: ${message.slice(0, 60)}` }));
		return { what, failed: message, requests: records };
	}
	const repeats = [];
	for (let run = 0; run < REPEATS; run += 1) {
		// oxlint-disable-next-line no-await-in-loop -- one run at a time, so that the runs don't slow each other down
		repeats.push(await runOnce(call));
	}

	const checked = check?.(first.result, first.requests);
	const requestChecks = first.requests.map((request) => checkRequest?.(request));
	const allChecks = [checked, ...requestChecks].filter((one) => one !== undefined);
	print(
		row({
			what,
			requests: String(first.requests.length),
			returned: returned(first.result),
			took: [
				sumOfTook(first.requests.map((request) => request.took)),
				medianOf(repeats.map((run) => sumOfTook(run.requests.map((request) => request.took)))),
			],
			call: [first.ms, median(repeats.map((run) => run.ms))],
			...(checked ? { exact: checked.text } : {}),
		})
	);
	for (const [position, request] of first.requests.entries()) {
		const same = repeats.map((run) => run.requests[position]);
		const requestCheck = requestChecks[position];
		print(
			row({
				what: `  ${request.method} ${shortPath(request.path)}, ${kB(request.bodyBytes)}`,
				returned: returnedBy(request),
				took: [request.took, medianOf(same.map((one) => one?.took))],
				call: [request.ms, median(same.map((one) => one?.ms ?? 0))],
				...(requestCheck ? { exact: requestCheck.text } : {}),
			})
		);
	}
	return {
		what,
		result: first.result,
		firstMs: first.ms,
		medianMs: median(repeats.map((run) => run.ms)),
		requests: first.requests,
		...(allChecks.length > 0 ? { exact: allChecks.every((one) => one.exact) } : {}),
	};
};

// What a search returned, in a few words
const pagesAndHits = (result: SearchResult) => `${result.matchingPages} pages, ${result.hits.length} hits`;

// Writes a search as a short label, with the text as it was typed
//
// `searchLabel({ text: 'arbeidsevne', sort: 'oldest' })` → `'search arbeidsevne, oldest'`
//
// `searchLabel({ text: '' }, 'gone or redirect')` → `'search (empty), gone or redirect'`
const searchLabel = (query: SearchQuery, extra = '') =>
	[`search ${query.text === '' ? '(empty)' : query.text}`, query.sort, extra].filter(Boolean).join(', ');

// Measures a call on the local archive. Nothing is cleared before the first run: requests to the archive only read.
const measureOnArchive = <Result>(call: Call<Result>) => measure(call, async () => {});

// The calls of every function of the reader on the local archive
const measureLocal = async (openSearch: ScaleOpenSearch) => {
	const archive = createArchive({ ...openSearch, fetch: recordingFetch });
	const changed = createArchive({ ...openSearch, fetch: recordingFetch, periodFilter: 'changed' });
	print(`Measuring on the local archive at ${openSearch.url}. Only requests that read are sent.`);
	print();
	printHeader();

	const run = measureOnArchive;
	const search = (query: SearchQuery, extra = '', reader: Archive = archive) =>
		run({ what: searchLabel(query, extra), call: () => reader.search(query), returned: pagesAndHits });

	const results: Measured<unknown>[] = [];
	results.push(
		await run({
			what: 'page(/aap)',
			call: () => archive.page(KEYS.aap),
			returned: (page) => (page ? 'a page' : 'none'),
		})
	);
	results.push(
		await run({
			what: 'title(/aap)',
			call: () => archive.title(KEYS.aap),
			returned: (title) => (title ? 'a title' : 'none'),
		})
	);
	results.push(
		await run({
			what: 'versions(/aap)',
			call: () => archive.versions(KEYS.aap),
			returned: (versions) => `${versions.length} versions`,
		})
	);
	results.push(
		await run({
			what: 'snapshot(/aap, 39)',
			call: () => archive.snapshot(KEYS.aap, 39),
			returned: (snapshot) => (snapshot ? 'a snapshot' : 'none'),
		})
	);
	results.push(
		await run({ what: 'stylesheet()', call: () => archive.stylesheet(), returned: (css) => `${css.length} characters` })
	);
	for (const sort of ['best', 'newest', 'oldest'] as const) {
		// oxlint-disable-next-line no-await-in-loop -- one call at a time, so that the calls don't slow each other down
		results.push(await search({ text: 'arbeidsevne', sort }));
	}
	for (const text of ['"10–14"', 'nav', 'er', '"nedsatt arbeidsevne"', '']) {
		// oxlint-disable-next-line no-await-in-loop -- one call at a time
		results.push(await search({ text }));
	}
	results.push(await search({ text: 'arbeidsevne', page: 2 }, 'page 2'));
	results.push(await search({ text: 'arbeidsevne', statuses: ['page'] }, 'on the site now'));
	results.push(await search({ text: 'arbeidsevne', statuses: ['gone', 'redirect'] }, 'gone or redirect'));
	const period = { from: '2026-11-10', to: '2026-11-20' };
	results.push(await search({ text: 'arbeidsevne', ...period }, '10–20 Nov, on-site'));
	results.push(await search({ text: 'arbeidsevne', ...period }, '10–20 Nov, changed', changed));
	results.push(await search({ text: '', statuses: ['page'], ...period }, 'now, 10–20 Nov'));
	results.push(
		await run({
			what: 'filterValues()',
			call: () => archive.filterValues(),
			returned: ({ types, languages }) => `${types.length} types, ${languages.length} langs`,
		})
	);
	results.push(
		await run({
			what: 'openByUrl(www.nav.no/aap)',
			call: () => archive.openByUrl({ url: 'www.nav.no/aap' }),
			returned: (answer) => answer.answer,
		})
	);
	results.push(
		await run({
			what: 'openByUrl(www.nav.no/aap, 2020-03-01)',
			call: () => archive.openByUrl({ url: 'www.nav.no/aap', on: '2020-03-01' }),
			returned: (answer) => answer.answer,
		})
	);
	results.push(
		await run({
			what: 'coverage()',
			call: () => archive.coverage(),
			returned: ({ from, checkedSince }) => `${from?.slice(0, 10) ?? '-'}, ${checkedSince?.slice(0, 10) ?? '-'}`,
		})
	);

	// The pages that link to /aap on three dates, as the Linked from tab asks: after `pnpm seed`, the table at the end
	// of 6 December 2026, the page that redirects now on 1 January 2024, and the page that is removed now on 1 June 2022
	const aapUrl = 'https://www.nav.no/aap';
	let linking: { key: string; number: number }[] = [];
	for (const [label, before] of [
		['2026-12-06', '2026-12-06T23:00:00.000Z'],
		['2024-01-01', '2024-01-01T23:00:00.000Z'],
		['2022-06-01', '2022-06-01T22:00:00.000Z'],
	] as const) {
		// oxlint-disable-next-line no-await-in-loop -- one call at a time
		const measured = await run({
			what: `linkedFrom(/aap, ${label})`,
			call: () => archive.linkedFrom(aapUrl, { before, except: KEYS.aap }),
			returned: (pages) => `${pages.length} pages`,
		});
		results.push(measured);
		if (label === '2026-12-06') linking = measured.result ?? [];
	}
	// The titles of the pages that link to /aap on 6 December 2026, and of the newest version of /aap, so that a request
	// is sent also when no page links
	const titlesOf = [{ key: KEYS.aap, number: 39 }, ...linking.map(({ key, number }) => ({ key, number }))];
	results.push(
		await run({
			what: `snapshotTitles(${titlesOf.length} ${titlesOf.length === 1 ? 'snapshot' : 'snapshots'})`,
			call: () => archive.snapshotTitles(titlesOf),
			returned: (titles) => `${titles.length} titles`,
		})
	);
	results.push(
		await run({
			what: 'pageWithUrl(/aap, 2025-02-03)',
			call: () => archive.pageWithUrl(aapUrl, '2025-02-03T23:00:00.000Z'),
			returned: (key) => (key === undefined ? 'none' : 'a key'),
		})
	);

	print();
	const failed = results.filter((result) => result.failed !== undefined);
	print(
		failed.length === 0
			? `Every one of the ${results.length} calls was answered. The times are in milliseconds: "took" is the sum of what OpenSearch reports, and "call" is the whole call, with sending and reading. A read of one document and \`_mget\` report no time: a call that sends only such requests has "-" as its took, and the took of a search leaves out its \`_mget\`.`
			: `${failed.length} of the ${results.length} calls failed: ${failed.map((result) => result.what).join('; ')}.`
	);
	return failed.length === 0;
};

// Sends a request of the script's own, which reads only, and returns the JSON of the answer
const sendOwn = async (
	openSearch: ScaleOpenSearch,
	method: string,
	path: string,
	body?: unknown,
	viaRecorder = false
) => {
	const authorization = `Basic ${Buffer.from(`${openSearch.username}:${openSearch.password}`).toString('base64')}`;
	const response = await (viaRecorder ? recordingFetch : fetch)(new URL(path, openSearch.url), {
		method,
		headers: { authorization, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
		...(body === undefined ? {} : { body: JSON.stringify(body) }),
	});
	if (!response.ok)
		throw new Error(`OpenSearch answered ${response.status} for ${method} ${path}: ${await response.text()}`);
	return (await response.json()) as unknown;
};

// Prints the numbers of the made-up archive, from its rules
const printNumbers = (archive: ScaleArchive) => {
	const onSiteNow = keysWithStatus(archive, ['page']).length;
	const gone = keysWithStatus(archive, ['gone']).length;
	const redirect = keysWithStatus(archive, ['redirect']).length;
	const long = archive.pages.filter(
		(page) => page.snapshots.filter((snapshot) => snapshot.status === 'page').length === 300
	).length;
	print(`The made-up archive: ${archive.pageCount} pages, every ${archive.longEvery}th with 300 versions.`);
	print(`  ${onSiteNow} are on the site now, ${gone} are removed and ${redirect} redirect. ${long} have 300 versions.`);
	print(`  ${archive.snapshotCount} snapshots. ${pagesInGroup(archive, 7).length} pages have skalagruppe7.`);
	const changedVersions = versionsChangedBetween(archive, PERIOD_START, PERIOD_END);
	const changedPages = pagesChangedBetween(archive, PERIOD_START, PERIOD_END);
	print(
		`  From ${PERIOD.from} to ${PERIOD.to}, ${changedVersions.length} versions on ${changedPages.length} pages started, and ${pagesOnSiteBetween(archive, PERIOD_START, PERIOD_END).length} pages had a version on the site.`
	);
	print(
		`  ${snapshotsWithLink(archive)} snapshots link to page 0. At the end of ${LINKED_BEFORE.slice(0, 10)}, ${pagesLinkingBefore(archive, LINKED_BEFORE, SCALE_LINKED_KEY).length} other pages link to it.`
	);
};

// Prints the size of the two indices of the made-up archive on disk
const printSizes = async (openSearch: ScaleOpenSearch) => {
	const indices = asList(
		await sendOwn(
			openSearch,
			'GET',
			`/_cat/indices/${SCALE_PAGES_INDEX},${SCALE_SNAPSHOTS_INDEX}?format=json&bytes=b&h=index,docs.count,store.size`
		)
	);
	for (const index of indices) {
		const bytes = Number(at(index, 'store.size'));
		print(
			`  ${String(at(index, 'index'))}: ${String(at(index, 'docs.count'))} documents, ${(bytes / 1024 / 1024).toFixed(1)} MB on disk`
		);
	}
};

/**
 * How one of the three ways of filtering did, for the last lines. `compared` says what the script compared with the
 * true answer.
 */
type Way = { label: string; compared: string; calls: Measured<SearchResult>[] };

// Writes how a way of filtering did, in sentences
const wayLines = ({ label, compared, calls }: Way) => {
	const failed = calls.filter((call) => call.failed !== undefined);
	const times = calls
		.filter((call) => call.failed === undefined)
		.map(
			(call) =>
				`${call.what.replace(/^search /u, 'for ').replace('(empty)', 'the empty text')}: ${Math.round(call.firstMs ?? 0)} ms the first time, ${Math.round(call.medianMs ?? 0)} ms as the median`
		)
		.join('; ');
	const exact = calls.every((call) => call.exact === true);
	return [
		failed.length === 0
			? `${label} was answered in every case. The whole call took ${times}.`
			: `${label} was not answered in ${failed.length} of ${calls.length} cases: ${failed.map((call) => `${call.what}: ${call.failed}`).join('; ')}.${times === '' ? '' : ` The others took ${times}.`}`,
		exact
			? `  It returned the true ${compared} in every case.`
			: `  It did not return the true ${compared} in every case: ${calls
					.filter((call) => call.exact !== true)
					.map((call) => call.what)
					.join('; ')}.`,
	];
};

// The calls on the made-up archive, with the true answers
const measureScale = async (openSearch: ScaleOpenSearch, archive: ScaleArchive) => {
	const options = { ...openSearch, indexPrefix: SCALE_PREFIX, fetch: recordingFetch };
	const reader = createArchive(options);
	const changedReader = createArchive({ ...options, periodFilter: 'changed' });
	const clearCaches = async () => {
		await sendOwn(openSearch, 'POST', `/${SCALE_PAGES_INDEX},${SCALE_SNAPSHOTS_INDEX}/_cache/clear`);
	};
	const run = <Result>(call: Call<Result>) => measure(call, clearCaches);

	const onSiteKeys = keysWithStatus(archive, ['page']);
	const idsAtStart = newestSnapshotIdsAt(archive, PERIOD_START);
	const checkKeys = (request: RequestRecord) =>
		kindOf(request) === 'keys' ? checkSame(keysIn(request), onSiteKeys) : undefined;
	const checkIds = (request: RequestRecord) =>
		kindOf(request) === 'ids' ? checkSame(idsIn(request), idsAtStart) : undefined;
	const checkBoth = (request: RequestRecord) => checkKeys(request) ?? checkIds(request);
	const search = (
		query: SearchQuery,
		extra: string,
		truth?: string[],
		checkRequest?: Call<SearchResult>['checkRequest'],
		searchReader = reader
	) =>
		run({
			what: searchLabel(query, extra),
			call: () => searchReader.search(query),
			returned: pagesAndHits,
			...(truth ? { check: (result: SearchResult) => checkCount(result.matchingPages, truth.length) } : {}),
			...(checkRequest ? { checkRequest } : {}),
		});

	// Asks for every page of hits of a search that was measured, one at a time, and compares the keys of the hits with
	// the true pages. Prints a line under the lines of the call, and adds the check to what the call gave. The made-up
	// word is on at most 170 pages, so that is at most 17 pages of hits.
	const checkEveryPage = async (
		measured: Measured<SearchResult>,
		query: SearchQuery,
		truth: string[],
		searchReader = reader
	): Promise<Measured<SearchResult>> => {
		if (measured.failed !== undefined) return measured;
		const found: string[] = [];
		for (let page = 1, lastPage = 1; page <= lastPage; page += 1) {
			// oxlint-disable-next-line no-await-in-loop -- the pages of hits are asked for one at a time
			const result = await searchReader.search({ ...query, page });
			lastPage = result.lastPage;
			found.push(...result.hits.map((hit) => hit.key));
		}
		const check = checkSame(found, truth);
		print(row({ what: '  the keys of every page of hits', returned: `${found.length} hits`, exact: check.text }));
		return { ...measured, exact: (measured.exact ?? true) && check.exact };
	};

	const all = archive.pages.map((page) => page.key);
	const group = pagesInGroup(archive, 7);
	const groupNow = new Set(pagesInGroup(archive, 7, { onSiteNow: true }));
	const onSite = pagesOnSiteBetween(archive, PERIOD_START, PERIOD_END);
	const onSiteSet = new Set(onSite);
	const onSiteNow = pagesOnSiteBetween(archive, PERIOD_START, PERIOD_END, { onSiteNow: true });
	const onSiteNowSet = new Set(onSiteNow);
	const changed = pagesChangedBetween(archive, PERIOD_START, PERIOD_END);
	const changedSet = new Set(changed);

	print();
	printHeader();
	print('The page today: the keys of the pages that are on the site now, and the search with them');
	const keys: Way = {
		label: `The search with the keys of the ${onSiteKeys.length} pages that are on the site now`,
		compared: 'number of pages, the keys of its first request, and the keys of every page of hits for skalagruppe7',
		calls: [],
	};
	const groupNowQuery: SearchQuery = { text: 'skalagruppe7', statuses: ['page'] };
	keys.calls.push(
		await checkEveryPage(await search(groupNowQuery, 'on the site now', [...groupNow], checkKeys), groupNowQuery, [
			...groupNow,
		])
	);
	keys.calls.push(await search({ text: '', statuses: ['page'] }, 'on the site now', onSiteKeys, checkKeys));

	print(
		`On the site between ${PERIOD.from} and ${PERIOD.to}: the newest snapshot of each page at the start, and the search with them`
	);
	const ids: Way = {
		label: `The way on-site, with the ids of the ${idsAtStart.length} newest snapshots at the start`,
		compared: 'number of pages, the ids of its first request, and the keys of every page of hits for skalagruppe7',
		calls: [],
	};
	const groupOnSiteQuery: SearchQuery = { text: 'skalagruppe7', ...PERIOD };
	const groupOnSite = group.filter((key) => onSiteSet.has(key));
	ids.calls.push(
		await checkEveryPage(
			await search(groupOnSiteQuery, 'on-site', groupOnSite, checkIds),
			groupOnSiteQuery,
			groupOnSite
		)
	);
	ids.calls.push(await search({ text: '', ...PERIOD }, 'on-site', onSite, checkIds));

	print('Both at once: on the site now, and on the site in the period');
	const both: Way = {
		label: 'Both at once, with the keys and the ids',
		compared:
			'number of pages, the keys and the ids of its first two requests, and the keys of every page of hits for skalagruppe7',
		calls: [],
	};
	const groupBothQuery: SearchQuery = { text: 'skalagruppe7', statuses: ['page'], ...PERIOD };
	const groupBoth = group.filter((key) => onSiteNowSet.has(key));
	both.calls.push(
		await checkEveryPage(await search(groupBothQuery, 'now, on-site', groupBoth, checkBoth), groupBothQuery, groupBoth)
	);
	both.calls.push(await search({ text: '', statuses: ['page'], ...PERIOD }, 'now, on-site', onSiteNow, checkBoth));

	print('Changed between: the versions that started in the period');
	const groupChanged = group.filter((key) => changedSet.has(key));
	const changedCalls = [
		await checkEveryPage(
			await search(groupOnSiteQuery, 'changed', groupChanged, undefined, changedReader),
			groupOnSiteQuery,
			groupChanged,
			changedReader
		),
		await search({ text: '', ...PERIOD }, 'changed', changed, undefined, changedReader),
	];

	print('Without a filter');
	const plain = [await search({ text: 'skalagruppe7' }, '', group), await search({ text: '' }, '', all)];

	print('Every page of hits: skalagruppe7, with the URL prefix www.nav.no/skala/7/');
	const prefixQuery = { text: 'skalagruppe7', urlPrefix: 'www.nav.no/skala/7/' };
	const prefixTruth = archive.pages
		.filter((page) => page.index % 100 === 7 && page.index % 40 === 7)
		.map((page) => page.key);
	const paging = await run({
		what: 'search skalagruppe7, skala/7/, all pages',
		call: async () => {
			const found: string[] = [];
			for (let page = 1, lastPage = 1; page <= lastPage; page += 1) {
				// oxlint-disable-next-line no-await-in-loop -- the pages of hits are asked for as a user asks for them, one at a time
				const result = await reader.search({ ...prefixQuery, page });
				lastPage = result.lastPage;
				found.push(...result.hits.map((hit) => hit.key));
			}
			return found;
		},
		returned: (found) => `${found.length} hits`,
		check: (found) => checkSame(found, prefixTruth),
	});

	// The calls with real words have no true answer: the script knows the pages of the made-up word only. A call that
	// fails is named in the last lines.
	const realWordCalls: Measured<SearchResult>[] = [];
	print('The cost with real words, with each sorting');
	for (const text of ['arbeidsevne', 'nav', 'er', '"nedsatt arbeidsevne"', '']) {
		for (const sort of ['best', 'newest', 'oldest'] as const) {
			// oxlint-disable-next-line no-await-in-loop -- one call at a time, so that the calls don't slow each other down
			realWordCalls.push(await search({ text, sort }, ''));
		}
	}

	print('The two filters with a real word');
	for (const [text, sort] of [
		['nav', 'best'],
		['er', 'newest'],
	] as const) {
		// oxlint-disable-next-line no-await-in-loop -- one call at a time, so that the calls don't slow each other down
		realWordCalls.push(await search({ text, sort, statuses: ['page'] }, 'on the site now'));
		// oxlint-disable-next-line no-await-in-loop -- one call at a time
		realWordCalls.push(await search({ text, sort, ...PERIOD }, 'on-site'));
		// oxlint-disable-next-line no-await-in-loop -- one call at a time
		realWordCalls.push(await search({ text, sort, statuses: ['page'], ...PERIOD }, 'now, on-site'));
	}

	// The search request itself, with the period asked for by a field that the archive doesn't have: `until`, the time
	// of the next snapshot of the page. It is the body of the viewer's search, with these clauses in place of the ids,
	// and without the request for the versions that match on the pages of the hits.
	print('The reference: the search of the period as if each snapshot had `until`, in one request of the script');
	const untilClauses = [
		{ range: { capturedAt: { lt: PERIOD_END } } },
		{
			bool: {
				should: [{ range: { until: { gt: PERIOD_START } } }, { bool: { must_not: { exists: { field: 'until' } } } }],
				minimum_should_match: 1,
			},
		},
	];
	const withUntil = (text: string, truth: string[]) =>
		run({
			what: `${text === '' ? 'the empty text' : text}, with until`,
			call: async () => {
				const answer = await sendOwn(
					openSearch,
					'POST',
					`/${SCALE_SNAPSHOTS_INDEX}/_search?filter_path=${SEARCH_FILTER_PATH.join(',')}`,
					searchBody(parseSearchText(text), { sort: 'best', page: 1, filter: untilClauses }),
					true
				);
				return Number(at(answer, 'aggregations', 'pages', 'count'));
			},
			returned: (count) => `${count} pages`,
			check: (count) => checkCount(count, truth.length),
		});
	const referenceForGroup = await withUntil(
		'skalagruppe7',
		group.filter((key) => onSiteSet.has(key))
	);
	const reference = await withUntil('', onSite);

	// Every version of every 8th page links to page 0. On a date late in 2026, the pages that link are those whose
	// newest snapshot then is a version, and each has had the link since its first version.
	print(`Linked from: the pages that link to page 0 at the end of ${LINKED_BEFORE.slice(0, 10)}`);
	const linkingTruth = pagesLinkingBefore(archive, LINKED_BEFORE, SCALE_LINKED_KEY);
	const linked = await run({
		what: 'linkedFrom(page 0)',
		call: () => reader.linkedFrom(SCALE_LINKED_URL, { before: LINKED_BEFORE, except: SCALE_LINKED_KEY }),
		returned: (pages) => `${pages.length} pages`,
		check: (pages) => {
			const same = checkSame(
				pages.map(({ key, number, since }) => `${key}:${number} since ${since}`),
				linkingTruth
			);
			const broken = pages.filter((page) => !page.unbroken).length;
			return broken === 0 ? same : { exact: false, text: `${same.text}, ${broken} not unbroken` };
		},
	});

	print('The other functions');
	const someone = archive.pages.find((page) => page.status === 'page' && page.snapshots.length > 1) ?? archive.pages[0];
	const someUrl = (someone?.url ?? '').replace('https://', '');
	const otherCalls = [
		await run({
			what: 'filterValues()',
			call: () => reader.filterValues(),
			returned: ({ types, languages }) => `${types.length} types, ${languages.length} langs`,
		}),
		await run({
			what: `openByUrl(${someUrl})`,
			call: () => reader.openByUrl({ url: someUrl }),
			returned: (answer) => answer.answer,
		}),
		await run({
			what: `openByUrl(…, ${PERIOD.to})`,
			call: () => reader.openByUrl({ url: someUrl, on: PERIOD.to }),
			returned: (answer) => answer.answer,
		}),
		await run({
			what: 'coverage()',
			call: () => reader.coverage(),
			returned: ({ from, checkedSince }) => `${from?.slice(0, 10) ?? '-'}, ${checkedSince?.slice(0, 10) ?? '-'}`,
		}),
		await run({
			what: `versions(${someUrl})`,
			call: () => reader.versions(someone?.key ?? ''),
			returned: (versions) => `${versions.length} versions`,
		}),
	];

	// Whether the count of pages is exact, next to what a `cardinality` aggregation returns for the same query
	print();
	print('The count of pages: what the search counted, what `cardinality` counts for its query, and the true number');
	const countCases: [string, Measured<SearchResult> | undefined, number][] = [
		['The empty text', plain[1], all.length],
		['The empty text, on the site now', keys.calls[1], onSiteKeys.length],
		['The empty text, on-site in the period', ids.calls[1], onSite.length],
		['The empty text, both', both.calls[1], onSiteNow.length],
		['The empty text, changed in the period', changedCalls[1], changed.length],
	];
	for (const [label, measured, truth] of countCases) {
		const body = measured?.requests.find((request) => kindOf(request) === 'search')?.body;
		if (!measured?.result || body === undefined) {
			print(`  ${label}: the search failed, so there is nothing to count`);
			continue;
		}
		// oxlint-disable-next-line no-await-in-loop -- one request at a time
		const answer = await sendOwn(
			openSearch,
			'POST',
			`/${SCALE_SNAPSHOTS_INDEX}/_search?filter_path=aggregations.pages.value`,
			{
				size: 0,
				track_total_hits: false,
				query: at(body, 'query'),
				aggs: { pages: { cardinality: { field: 'key', precision_threshold: 40_000 } } },
			}
		);
		const cardinality = Number(at(answer, 'aggregations', 'pages', 'value'));
		print(
			`  ${`${label}:`.padEnd(40)} search ${String(measured.result.matchingPages).padStart(6)}, cardinality ${String(cardinality).padStart(6)}, true ${String(truth).padStart(6)}`
		);
	}

	// The five cases above can all be exact. This asks for the pages that have a snapshot from before the first of each
	// month, which is a list of pages that grows from none to all of them, and counts them both ways in one request.
	let months = 0;
	let different = 0;
	let largest = 0;
	for (let month = 0; month < 80; month += 1) {
		// oxlint-disable-next-line no-await-in-loop -- one request at a time
		const answer = await sendOwn(
			openSearch,
			'POST',
			`/${SCALE_SNAPSHOTS_INDEX}/_search?filter_path=aggregations.buckets.count,aggregations.estimate.value`,
			{
				size: 0,
				track_total_hits: false,
				query: { range: { capturedAt: { lt: new Date(Date.UTC(2020, month, 1)).toISOString() } } },
				aggs: {
					byKey: { terms: { field: 'key', size: 65_535 } },
					buckets: { stats_bucket: { buckets_path: 'byKey>_count' } },
					estimate: { cardinality: { field: 'key', precision_threshold: 40_000 } },
				},
			}
		);
		const difference = Math.abs(
			Number(at(answer, 'aggregations', 'estimate', 'value')) - Number(at(answer, 'aggregations', 'buckets', 'count'))
		);
		months += 1;
		if (difference > 0) different += 1;
		largest = Math.max(largest, difference);
	}
	print(
		`  The pages with a snapshot from before the first of a month, for ${months} months from January 2020: \`cardinality\` differs from the number of buckets in ${different}, by ${largest} at the most.`
	);

	const onSiteEmpty = ids.calls[1];
	print();
	print('The two filters at this size:');
	for (const way of [keys, ids, both]) for (const line of wayLines(way)) print(line);
	const changedEmpty = changedCalls[1];
	if (changedEmpty?.result && onSiteEmpty?.result) {
		print(
			`"Changed between" found ${changedEmpty.result.matchingPages} pages for the empty text in the period, ${onSiteEmpty.result.matchingPages - changedEmpty.result.matchingPages} fewer than the way on-site. For what it asks, it ${changedCalls.every((call) => call.exact === true) ? 'returned' : 'did not return'} the true number of pages for both searches, and the true keys on every page of hits for skalagruppe7.`
		);
	}
	const onSiteGroup = ids.calls[0];
	if (reference.result !== undefined && onSiteEmpty?.medianMs !== undefined && onSiteGroup?.medianMs !== undefined) {
		print(
			`With a field \`until\` the search of the same period needs no request for the ids, and found ${reference.exact === true && referenceForGroup.exact === true ? 'the true number of pages' : 'not the true number of pages'} for both. The search request took ${Math.round(referenceForGroup.medianMs ?? 0)} ms as the median for skalagruppe7, and ${Math.round(reference.medianMs ?? 0)} ms for the empty text. The whole call in the way on-site, which also asks for the ids, for the versions that match on the pages of the hits, and for those pages, took ${Math.round(onSiteGroup.medianMs)} ms and ${Math.round(onSiteEmpty.medianMs)} ms.`
		);
	}
	print(
		`Every page of hits for skalagruppe7 under skala/7/ ${paging.exact === true ? 'had the true keys, each once' : 'did not have the true keys, each once'}.`
	);
	if (linked.result !== undefined) {
		print(
			`Linked from returned ${linked.result.length} pages for page 0, and the rules give ${linkingTruth.length}: ${linked.exact === true ? 'the true pages, each with its version and the time of its first link' : 'not the true pages'}. The whole call took ${Math.round(linked.firstMs ?? 0)} ms the first time, and ${Math.round(linked.medianMs ?? 0)} ms as the median.`
		);
	}
	const others = [
		...plain,
		...changedCalls,
		paging,
		referenceForGroup,
		reference,
		...realWordCalls,
		...otherCalls,
		linked,
	];
	const failedOthers = others.filter((call) => call.failed !== undefined);
	if (failedOthers.length > 0) print(`These other calls failed: ${failedOthers.map((call) => call.what).join('; ')}.`);
	return (
		[keys, ids, both].every((way) => way.calls.every((call) => call.failed === undefined)) && failedOthers.length === 0
	);
};

const main = async () => {
	const { values } = parseArgs({
		options: {
			scale: { type: 'boolean', default: false },
			pages: { type: 'string', default: '17000' },
			'long-every': { type: 'string', default: '800' },
			keep: { type: 'boolean', default: false },
		},
	});
	const openSearch = scaleOpenSearchFromEnv();
	if (!values.scale) {
		process.exitCode = (await measureLocal(openSearch)) ? 0 : 1;
		return;
	}

	const pages = Number(values.pages);
	const longEvery = Number(values['long-every']);
	if (!Number.isInteger(pages) || pages < 1)
		throw new Error('--pages takes a whole number above 0, such as --pages 2000');
	if (!Number.isInteger(longEvery) || longEvery < 1)
		throw new Error('--long-every takes a whole number above 0, such as --long-every 30');
	const archive = scaleArchive(pages, longEvery);
	printNumbers(archive);

	try {
		if (await isScaleArchiveStored(archive, openSearch)) {
			print(
				`The two indices that start with ${SCALE_PREFIX} are stored with these numbers. Measuring on them without storing them again.`
			);
		} else {
			print(`Storing the made-up archive in ${SCALE_PAGES_INDEX} and ${SCALE_SNAPSHOTS_INDEX}.`);
			const report = await storeScaleArchive(archive, openSearch, {
				onProgress: (stored) => {
					if (stored % 5000 === 0) print(`  ${stored} of ${archive.pageCount} pages sent`);
				},
			});
			print(
				`Stored ${report.pages} pages and ${report.snapshots} snapshots in ${(report.milliseconds / 1000).toFixed(1)} seconds: ${report.requests} requests with ${(report.bytes / 1024 / 1024).toFixed(1)} MB.`
			);
		}
		await printSizes(openSearch);
		process.exitCode = (await measureScale(openSearch, archive)) ? 0 : 1;
	} finally {
		if (values.keep) {
			print(`The two indices that start with ${SCALE_PREFIX} are kept (--keep).`);
		} else {
			await deleteScaleArchive(openSearch);
			print(`Deleted the two indices that start with ${SCALE_PREFIX}.`);
		}
	}
};

await main();
