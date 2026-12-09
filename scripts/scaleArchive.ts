// A made-up archive of the size of the real one, for `scripts/measure.ts`.
//
// The real archive has not been made yet: no run of the replay over every page has been done, so nobody knows how many
// snapshots it will have. This file makes an archive from two numbers, the number of pages and how often a page has
// 300 versions, by fixed rules and without a random number. From the same rules it computes the true answer of each
// search that the measurement compares with: which pages have a status now, which version of each page was the newest
// at a time, which pages had a version on the site in a period or changed in it, and which pages have a made-up word.
// Those answers are written from the rules alone, and use nothing of `src/lib/`, so that the measurement compares the
// viewer with something that was written apart from it.
//
// It stores the archive in two indices of the OpenSearch on this machine, `viewer-scale-ingestion-pages-v1` and
// `viewer-scale-ingestion-snapshots-v1`, with the mappings of the archive that `pnpm seed` made, and the texts of its
// snapshots. The rules are the ones of section 10 of PLAN-viewer-step-2.md:
//
// - Page `i`, from 0, has the key `<i as 8 hexadecimal digits>-0000-4000-8000-<i as 12>:no` and the URL
//   `https://www.nav.no/skala/<i % 40>/side-<i>`.
// - It has `1 + i % 5` versions, or 300 when `i` is a multiple of `longEvery`.
// - The last pages are removed or redirect now: of 17 000 pages, 700 are removed and then 300 redirect. A smaller
//   archive has as many of each for every 17 000 pages, rounded. Such a page has one more snapshot, 45 days after its
//   last version.
// - The first version of page `i` is from 2020-01-01T08:00:00.000Z and `i % 1500` days later, and each next one is
//   `20 + i % 200` days after the one before. A page with 300 versions starts `(j % 22) × 30` days after
//   2020-01-01T08:00:00.000Z, where `j` is `i / longEvery`, and has 5 days between two versions.
// - Every version of page `i` has the title, the text, the language and the type of version `i % <count>` of the
//   local archive, and a line of made-up words after the text: `skalaside<i>`, `skalagruppe<i % 100>` and
//   `skalaversjon<n>`, where `n` is the number of the version.
// - A snapshot has `until`, the `capturedAt` of the next snapshot of its page, which the archive doesn't have.
// - Every version of page `i` links to the URL of page 0 when `i` can be divided by 8: 2 125 of 17 000 pages, page 0
//   among them. That is the rule of section 6.4 of PLAN-viewer-step-3.md, for the Linked from tab.

/** The prefix of the two indices of the made-up archive. */
export const SCALE_PREFIX = 'viewer-scale-';

/** The index that the made-up archive stores the document of each page in. */
export const SCALE_PAGES_INDEX = `${SCALE_PREFIX}ingestion-pages-v1`;

/** The index that the made-up archive stores the snapshots in. */
export const SCALE_SNAPSHOTS_INDEX = `${SCALE_PREFIX}ingestion-snapshots-v1`;

/**
 * The time every page that is on the site now was last checked, as `checkedAt` of its document. It is after every
 * snapshot of the made-up archive. A page that is removed or redirects has the time of that snapshot, because a full
 * sweep doesn't check it again.
 */
export const SCALE_LAST_CHECK = '2026-12-05T01:00:00.000Z';

/** The URL that the versions of every 8th page of the made-up archive link to: the URL of page 0. */
export const SCALE_LINKED_URL = 'https://www.nav.no/skala/0/side-0';

/** The key of page 0, whose URL the other pages link to. `linkedFrom()` leaves it out of its own list. */
export const SCALE_LINKED_KEY = '00000000-0000-4000-8000-000000000000:no';

// Every version of a page whose number can be divided by this links to `SCALE_LINKED_URL`
const LINKS_EVERY = 8;

const DAY = 24 * 60 * 60 * 1000;
const FIRST_TIME = Date.parse('2020-01-01T08:00:00.000Z');
const LONG_PAGE_VERSIONS = 300;
// The size of a `_bulk` request. The OpenSearch on this machine has a heap of 512 MB.
const MOST_BYTES_IN_A_REQUEST = 5 * 1024 * 1024;

/** A snapshot of the made-up archive, without its texts. */
export type ScaleSnapshot = {
	number: number;
	capturedAt: string;
	status: 'page' | 'gone' | 'redirect';
	/** The `capturedAt` of the next snapshot of the page. The newest snapshot has none. */
	until?: string;
};

/** A page of the made-up archive. */
export type ScalePage = {
	/** The number of the page, from 0, which every rule is made from */
	index: number;
	key: string;
	url: string;
	/** The status of the newest snapshot */
	status: 'page' | 'gone' | 'redirect';
	/** The URL that the page redirects to, when it redirects now */
	location?: string;
	/** In the order of their numbers, which is the order of their times */
	snapshots: ScaleSnapshot[];
};

/** The made-up archive: its two numbers, and its pages in the order of their numbers. */
export type ScaleArchive = {
	pageCount: number;
	longEvery: number;
	pages: ScalePage[];
	/** The number of snapshots of every page together */
	snapshotCount: number;
};

/** A snapshot of the made-up archive, by the key of its page and its number. */
export type ScaleSnapshotRef = { key: string; number: number };

/** Where the OpenSearch is, and how to log in to it. */
export type ScaleOpenSearch = { url: string; username: string; password: string };

const hex = (value: number, digits: number) => value.toString(16).padStart(digits, '0');

// Makes the number of pages that are removed, and the number that redirect, for an archive of `pageCount` pages: 700
// and 300 of every 17 000.
//
// `statusCounts(17000)` → `{ gone: 700, redirect: 300 }`, and `statusCounts(2000)` → `{ gone: 82, redirect: 35 }`
const statusCounts = (pageCount: number) => ({
	gone: Math.round((pageCount * 700) / 17_000),
	redirect: Math.round((pageCount * 300) / 17_000),
});

/**
 * Makes the made-up archive from the number of pages and how often a page has 300 versions. Nothing in it is random,
 * so two calls with the same numbers make the same archive.
 *
 * @example
 * `scaleArchive(17000, 800)` → 17 000 pages and 58 578 snapshots. Its first page is
 * `{ index: 0, key: '00000000-0000-4000-8000-000000000000:no', url: 'https://www.nav.no/skala/0/side-0', status: 'page', snapshots: [{ number: 1, capturedAt: '2020-01-01T08:00:00.000Z', status: 'page', until: '2020-01-06T08:00:00.000Z' }, …] }`,
 * with 300 snapshots
 *
 * `scaleArchive(17000, 30).snapshotCount` → `221533`
 */
export const scaleArchive = (pageCount: number, longEvery: number): ScaleArchive => {
	if (!Number.isInteger(pageCount) || pageCount < 1) throw new Error(`The number of pages is ${pageCount}`);
	if (!Number.isInteger(longEvery) || longEvery < 1)
		throw new Error(`Every ${longEvery}th page can't have 300 versions`);

	const counts = statusCounts(pageCount);
	const firstGone = pageCount - counts.gone - counts.redirect;
	const firstRedirect = pageCount - counts.redirect;
	let snapshotCount = 0;

	const pages = Array.from({ length: pageCount }, (_, index): ScalePage => {
		const isLong = index % longEvery === 0;
		const versions = isLong ? LONG_PAGE_VERSIONS : 1 + (index % 5);
		const first = isLong
			? FIRST_TIME + (Math.floor(index / longEvery) % 22) * 30 * DAY
			: FIRST_TIME + (index % 1500) * DAY;
		const step = (isLong ? 5 : 20 + (index % 200)) * DAY;
		const times = Array.from({ length: versions }, (_unused, version) => first + version * step);
		const status = index >= firstRedirect ? 'redirect' : index >= firstGone ? 'gone' : 'page';
		if (status !== 'page') times.push(first + (versions - 1) * step + 45 * DAY);

		const snapshots = times.map((time, position): ScaleSnapshot => {
			const snapshot: ScaleSnapshot = {
				number: position + 1,
				capturedAt: new Date(time).toISOString(),
				status: position < versions ? 'page' : status,
			};
			const next = times[position + 1];
			if (next !== undefined) snapshot.until = new Date(next).toISOString();
			return snapshot;
		});
		snapshotCount += snapshots.length;
		const url = `https://www.nav.no/skala/${index % 40}/side-${index}`;
		return {
			index,
			key: `${hex(index, 8)}-0000-4000-8000-${hex(index, 12)}:no`,
			url,
			status,
			...(status === 'redirect' ? { location: `${url}-ny` } : {}),
			snapshots,
		};
	});
	return { pageCount, longEvery, pages, snapshotCount };
};

// Leaves out the pages that are not on the site now, when `onSiteNow` is true
const pagesToCheck = (archive: ScaleArchive, onSiteNow = false) =>
	onSiteNow ? archive.pages.filter((page) => page.status === 'page') : archive.pages;

/**
 * Returns the keys of the pages whose newest snapshot has one of the statuses, in the order of the pages.
 *
 * @example
 * `keysWithStatus(scaleArchive(17000, 800), ['page']).length` → `16000`, and with `['gone', 'redirect']` → `1000`
 */
export const keysWithStatus = (archive: ScaleArchive, statuses: ScalePage['status'][]): string[] =>
	archive.pages.filter((page) => statuses.includes(page.status)).map((page) => page.key);

/**
 * Returns the newest snapshot of each page at a time or before it, as the id of its document, `<key>:<number>`. A page
 * whose first snapshot is after the time has none. The snapshot can be a removal or a redirect.
 *
 * @example
 * `newestSnapshotIdsAt(scaleArchive(17000, 800), '2024-12-31T23:00:00.000Z').length` → `17000`
 *
 * `newestSnapshotIdsAt(scaleArchive(17000, 800), '2020-01-01T08:00:00.000Z')` → 11 ids, of the pages whose first
 * version is from that time: `['00000000-0000-4000-8000-000000000000:no:1', '000005dc-0000-4000-8000-0000000005dc:no:1', …]`
 */
export const newestSnapshotIdsAt = (archive: ScaleArchive, time: string, { onSiteNow = false } = {}): string[] =>
	pagesToCheck(archive, onSiteNow).flatMap((page) => {
		const newest = page.snapshots.findLast((snapshot) => snapshot.capturedAt <= time);
		return newest ? [`${page.key}:${newest.number}`] : [];
	});

/**
 * Returns the keys of the pages that had a version on the site in a period: a `page` snapshot from before the end, whose
 * next snapshot is from after the start, or that has none after it. `start` is in the period and `end` is not.
 *
 * @example
 * `pagesOnSiteBetween(scaleArchive(17000, 800), '2024-12-31T23:00:00.000Z', '2025-06-30T22:00:00.000Z').length` →
 * `16068`
 */
export const pagesOnSiteBetween = (
	archive: ScaleArchive,
	start: string,
	end: string,
	{ onSiteNow = false } = {}
): string[] =>
	pagesToCheck(archive, onSiteNow)
		.filter((page) =>
			page.snapshots.some(
				(snapshot) =>
					snapshot.status === 'page' &&
					snapshot.capturedAt < end &&
					(snapshot.until === undefined || snapshot.until > start)
			)
		)
		.map((page) => page.key);

/**
 * Returns the versions that started in a period: the `page` snapshots from the start or later and from before the
 * end.
 *
 * @example
 * `versionsChangedBetween(scaleArchive(17000, 800), '2024-12-31T23:00:00.000Z', '2025-06-30T22:00:00.000Z').length` →
 * `951`
 */
export const versionsChangedBetween = (
	archive: ScaleArchive,
	start: string,
	end: string,
	{ onSiteNow = false } = {}
): ScaleSnapshotRef[] =>
	pagesToCheck(archive, onSiteNow).flatMap((page) =>
		page.snapshots
			.filter((snapshot) => snapshot.status === 'page' && snapshot.capturedAt >= start && snapshot.capturedAt < end)
			.map((snapshot) => ({ key: page.key, number: snapshot.number }))
	);

/**
 * Returns the keys of the pages that have a version that started in a period, as `versionsChangedBetween()` finds the
 * versions.
 *
 * @example
 * `pagesChangedBetween(scaleArchive(17000, 800), '2024-12-31T23:00:00.000Z', '2025-06-30T22:00:00.000Z').length` →
 * `663`
 */
export const pagesChangedBetween = (
	archive: ScaleArchive,
	start: string,
	end: string,
	{ onSiteNow = false } = {}
): string[] => [...new Set(versionsChangedBetween(archive, start, end, { onSiteNow }).map((version) => version.key))];

/**
 * Returns the keys of the pages whose versions have the made-up word `skalagruppe<group>`: the pages whose number ends
 * with the two digits of the group.
 *
 * @example
 * `pagesInGroup(scaleArchive(17000, 800), 7).length` → `170`, the first of them
 * `'00000007-0000-4000-8000-000000000007:no'`
 */
export const pagesInGroup = (archive: ScaleArchive, group: number, { onSiteNow = false } = {}): string[] =>
	pagesToCheck(archive, onSiteNow)
		.filter((page) => page.index % 100 === group)
		.map((page) => page.key);

// Whether the versions of a page link to `SCALE_LINKED_URL`
const linksToPageZero = (page: ScalePage) => page.index % LINKS_EVERY === 0;

/**
 * Returns the pages that linked to `SCALE_LINKED_URL` when the time `before` began, as `linkedFrom()` of the reader
 * should find them, each written as `<key>:<number> since <time>`, in the order of the pages. A page is in the list
 * when its newest snapshot from before the time is a version: every version of such a page has the link, so a page
 * that was removed or redirects then doesn't link. `number` is that version, and `since` is the time of the first
 * version, from which every snapshot has the link. The page with the key `except` is left out.
 *
 * @example
 * `pagesLinkingBefore(scaleArchive(17000, 800), '2026-12-01T23:00:00.000Z', SCALE_LINKED_KEY).length` → `1999`, the
 * first of them `'00000008-0000-4000-8000-000000000008:no:4 since 2020-01-09T08:00:00.000Z'`
 *
 * `pagesLinkingBefore(scaleArchive(17000, 800), '2020-01-02T00:00:00.000Z', SCALE_LINKED_KEY)` → the 4 pages 3000,
 * 6000, 9000 and 15 000, whose first version is from 2020-01-01T08:00:00.000Z, the first of them
 * `'00000bb8-0000-4000-8000-000000000bb8:no:1 since 2020-01-01T08:00:00.000Z'`. Page 0 is left out.
 */
export const pagesLinkingBefore = (archive: ScaleArchive, before: string, except: string): string[] =>
	archive.pages
		.filter((page) => linksToPageZero(page) && page.key !== except)
		.flatMap((page) => {
			const newest = page.snapshots.findLast((snapshot) => snapshot.capturedAt < before);
			const first = page.snapshots[0];
			return newest?.status === 'page' && first ? [`${page.key}:${newest.number} since ${first.capturedAt}`] : [];
		});

/**
 * Returns how many snapshots of the made-up archive have a link to `SCALE_LINKED_URL`: every version of every 8th page.
 *
 * @example
 * `snapshotsWithLink(scaleArchive(17000, 800))` → `12953`, and `snapshotsWithLink(scaleArchive(17000, 30))` → `48833`
 */
export const snapshotsWithLink = (archive: ScaleArchive): number =>
	archive.pages
		.filter((page) => linksToPageZero(page))
		.reduce((total, page) => total + page.snapshots.filter((snapshot) => snapshot.status === 'page').length, 0);

/**
 * Reads where the OpenSearch is from `OPEN_SEARCH_URI`, `OPEN_SEARCH_USERNAME` and `OPEN_SEARCH_PASSWORD`, as
 * `scripts/seed.ts` does. Throws when the host is not this machine, because the made-up archive is stored and deleted
 * there.
 *
 * @example
 * With the variables of `.env.development`: `scaleOpenSearchFromEnv()` →
 * `{ url: 'http://localhost:9200', username: 'user', password: 'password' }`
 */
export const scaleOpenSearchFromEnv = (): ScaleOpenSearch => {
	const url = process.env.OPEN_SEARCH_URI;
	if (!url) throw new Error('OPEN_SEARCH_URI is not set. Run the script with `--env-file=.env.development`.');
	return checkedOpenSearch({
		url,
		username: process.env.OPEN_SEARCH_USERNAME ?? '',
		password: process.env.OPEN_SEARCH_PASSWORD ?? '',
	});
};

// Throws when the OpenSearch is not on this machine, and returns it as it is when it is
//
// `checkedOpenSearch({ url: 'http://localhost:9200', username: 'user', password: 'password' })` → the same object
//
// `checkedOpenSearch({ url: 'https://opensearch.example.com', … })` throws `The made-up archive is stored in indices
// that are made and deleted, so it only runs against this machine, and not https://opensearch.example.com`
const checkedOpenSearch = (openSearch: ScaleOpenSearch) => {
	if (!['localhost', '127.0.0.1', '[::1]'].includes(new URL(openSearch.url).hostname)) {
		throw new Error(
			`The made-up archive is stored in indices that are made and deleted, so it only runs against this machine, and not ${openSearch.url}`
		);
	}
	return openSearch;
};

// Makes a function that sends a request to OpenSearch and returns the answer. It throws for a status that is not 2xx
// and not in `allowed`, and, when it is made, for an OpenSearch that is not on this machine.
//
// `await send('GET', '/ingestion-pages-v1/_count')` → a response with the status 200 and `{ count: 202, … }`, in the
// local archive on 2026-12-07, where `send = openSearchClient(scaleOpenSearchFromEnv())`
//
// `await send('GET', '/viewer-p9-none/_count', undefined, [404])` → a response with the status 404. Without `[404]` it
// throws `OpenSearch answered 404 for GET /viewer-p9-none/_count: …`.
const openSearchClient = (openSearch: ScaleOpenSearch) => {
	const { url } = checkedOpenSearch(openSearch);
	const authorization = `Basic ${Buffer.from(`${openSearch.username}:${openSearch.password}`).toString('base64')}`;
	return async (method: string, path: string, body?: string, allowed: number[] = []) => {
		const contentType = path.startsWith('/_bulk') ? 'application/x-ndjson' : 'application/json';
		const response = await fetch(new URL(path, url), {
			method,
			headers: { authorization, ...(body === undefined ? {} : { 'content-type': contentType }) },
			...(body === undefined ? {} : { body }),
		});
		if (!response.ok && !allowed.includes(response.status)) {
			throw new Error(`OpenSearch answered ${response.status} for ${method} ${path}: ${await response.text()}`);
		}
		return response;
	};
};

type Texts = { title: string; text: string; lang: string; meta: { type?: string } };

// Reads the title, the text, the language and the type of every `page` snapshot of the local archive, in the order of
// their keys and numbers, so that the same archive gives the same texts each time. Throws when it has none.
//
// `(await readTexts(send)).length` → `242`, and `(await readTexts(send))[7].title` → `'Tabell 11. Personer tidligere
// registrert med tidsbegrenset uførestønad fordelt på status på arbeidsm - nav.no'`, in the local archive on 2026-12-07
const readTexts = async (send: ReturnType<typeof openSearchClient>): Promise<Texts[]> => {
	const body = {
		size: 10_000,
		query: { term: { status: 'page' } },
		_source: ['title', 'text', 'lang', 'meta.type'],
		sort: [{ key: 'asc' }, { number: 'asc' }],
	};
	const answer = (await (
		await send('POST', '/ingestion-snapshots-v1/_search?filter_path=hits.hits._source', JSON.stringify(body))
	).json()) as { hits?: { hits: { _source: Partial<Texts> }[] } };
	const texts = (answer.hits?.hits ?? []).map(({ _source }) => ({
		title: _source.title ?? '',
		text: _source.text ?? '',
		lang: _source.lang ?? 'no',
		meta: _source.meta?.type === undefined ? {} : { type: _source.meta.type },
	}));
	if (texts.length === 0) throw new Error('The archive has no page with a text. Run `pnpm seed` first.');
	return texts;
};

// Reads the mapping of an index of the archive. Throws when the archive has no such index.
//
// `await readMapping(send, 'ingestion-pages-v1')` → `{ dynamic: 'false', properties: { capturedAt: { type: 'date' },
// checkedAt: { type: 'date' }, key: { type: 'keyword' }, lastSeenUrl: { type: 'keyword' }, … } }`
//
// `await readMapping(send, 'viewer-p9-none')` throws "OpenSearch has no index viewer-p9-none. Run `pnpm seed` first."
const readMapping = async (send: ReturnType<typeof openSearchClient>, index: string) => {
	const response = await send('GET', `/${index}/_mapping`, undefined, [404]);
	if (response.status === 404) throw new Error(`OpenSearch has no index ${index}. Run \`pnpm seed\` first.`);
	const { mappings } = ((await response.json()) as Record<string, { mappings?: { properties?: object } }>)[index] ?? {};
	if (!mappings) throw new Error(`OpenSearch returned no mapping for ${index}`);
	return mappings;
};

// Makes the document of each snapshot of a page, in the form that the sink stores, with the field `until` and without
// the HTML, the hash and the files, which the reader doesn't search in. A version of every 8th page has one link, to
// `SCALE_LINKED_URL`, as the parser writes a link, and the version of any other page has none.
//
// The second version of page 7, stored on 2026-12-07 with the texts of the local archive, is
// `{ key: '00000007-0000-4000-8000-000000000007:no', number: 2, status: 'page', capturedAt: '2020-02-04T08:00:00.000Z', url: 'https://www.nav.no/skala/7/side-7', until: '2020-03-02T08:00:00.000Z', cause: 'replay', version: { id: '00000007-0000-4000-8000-000000000002', time: '2020-02-04T08:00:00.000Z' }, title: 'Tabell 11. Personer tidligere registrert … - nav.no', text: 'Tabell 11. … skalaside7 skalagruppe7 skalaversjon2', lang: 'no', meta: { type: 'no.nav.navno:large-table' } }`,
// and since 2026-12-08 also `links: []`. The versions of page 8 have
// `links: [{ href: 'https://www.nav.no/skala/0/side-0', text: 'Side 0', kind: 'page' }]`.
const snapshotDocumentsOf = (page: ScalePage, texts: Texts) =>
	page.snapshots.map((snapshot) => {
		const common = {
			key: page.key,
			number: snapshot.number,
			status: snapshot.status,
			capturedAt: snapshot.capturedAt,
			url: page.url,
			...(snapshot.until === undefined ? {} : { until: snapshot.until }),
		};
		if (snapshot.status === 'gone') return { ...common, cause: 'sweep' };
		if (snapshot.status === 'redirect') return { ...common, cause: 'sweep', location: page.location };
		return {
			...common,
			cause: 'replay',
			// The id of a version in XP has the form of a content id. This one is made from the page and the number.
			version: { id: `${hex(page.index, 8)}-0000-4000-8000-${hex(snapshot.number, 12)}`, time: snapshot.capturedAt },
			title: texts.title,
			text: `${texts.text}\nskalaside${page.index} skalagruppe${page.index % 100} skalaversjon${snapshot.number}`,
			lang: texts.lang,
			meta: texts.meta,
			links: linksToPageZero(page) ? [{ href: SCALE_LINKED_URL, text: 'Side 0', kind: 'page' }] : [],
		};
	});

// Makes the document of a page as `pageDocumentOf()` in the sink makes it from the newest snapshot, with `checkedAt` as
// a full sweep leaves it: `SCALE_LAST_CHECK` for a page that is on the site, and the time of the newest snapshot for one
// that is removed or redirects.
//
// Page 7 of `scaleArchive(2000, 800)`, with the texts of the local archive on 2026-12-07, is
// `{ key: '00000007-0000-4000-8000-000000000007:no', number: 3, status: 'page', capturedAt: '2020-03-02T08:00:00.000Z', checkedAt: '2026-12-05T01:00:00.000Z', lastSeenUrl: 'https://www.nav.no/skala/7/side-7', title: 'Tabell 11. … - nav.no' }`.
// Page 1965 is `{ key: '000007ad-0000-4000-8000-0000000007ad:no', number: 2, status: 'redirect', capturedAt: '2021-05-25T08:00:00.000Z', checkedAt: '2021-05-25T08:00:00.000Z', lastSeenUrl: 'https://www.nav.no/skala/5/side-1965', location: 'https://www.nav.no/skala/5/side-1965-ny' }`.
const pageDocumentOf = (page: ScalePage, texts: Texts) => {
	const newest = page.snapshots.at(-1);
	if (!newest) throw new Error(`Page ${page.index} has no snapshot`);
	return {
		key: page.key,
		number: newest.number,
		status: newest.status,
		capturedAt: newest.capturedAt,
		checkedAt: newest.status === 'page' ? SCALE_LAST_CHECK : newest.capturedAt,
		lastSeenUrl: page.url,
		...(newest.status === 'page' ? { title: texts.title } : {}),
		...(newest.status === 'redirect' ? { location: page.location } : {}),
	};
};

/** What `storeScaleArchive()` did. */
export type ScaleStoreReport = {
	pages: number;
	snapshots: number;
	/** The number of `_bulk` requests */
	requests: number;
	/** The bytes of the bodies of the `_bulk` requests */
	bytes: number;
	/** From the first request to the end of the refresh */
	milliseconds: number;
};

/**
 * Stores the made-up archive in `viewer-scale-ingestion-pages-v1` and `viewer-scale-ingestion-snapshots-v1`. It deletes
 * the two indices if they are there, and makes them with the mappings of the archive in the same OpenSearch, with
 * `until` as a date in the one of the snapshots. Every version gets the texts of a snapshot of that archive. The
 * documents are sent in `_bulk` requests of at most 5 MB. Throws for a host that is not this machine, when the archive
 * has no index, and when OpenSearch reports an error for a document.
 *
 * @example
 * `await storeScaleArchive(scaleArchive(2000, 800), scaleOpenSearchFromEnv())` →
 * `{ pages: 2000, snapshots: 7014, requests: 15, bytes: 74779333, milliseconds: 6590 }` on 2026-12-07, with the 242
 * texts of the local archive. That was before the snapshots got their links, which add some bytes.
 */
export const storeScaleArchive = async (
	archive: ScaleArchive,
	openSearch: ScaleOpenSearch,
	{ onProgress }: { onProgress?: (storedPages: number) => void } = {}
): Promise<ScaleStoreReport> => {
	const send = openSearchClient(openSearch);
	const started = performance.now();
	const [pageMapping, snapshotMapping, texts] = await Promise.all([
		readMapping(send, 'ingestion-pages-v1'),
		readMapping(send, 'ingestion-snapshots-v1'),
		readTexts(send),
	]);

	// Without refreshes while it is filled, OpenSearch stores the documents faster. One refresh follows at the end.
	const settings = { number_of_replicas: 0, refresh_interval: '-1' };
	await deleteScaleArchive(openSearch);
	await send('PUT', `/${SCALE_PAGES_INDEX}`, JSON.stringify({ settings, mappings: pageMapping }));
	await send(
		'PUT',
		`/${SCALE_SNAPSHOTS_INDEX}`,
		JSON.stringify({
			settings,
			mappings: {
				...snapshotMapping,
				properties: { ...snapshotMapping.properties, until: { type: 'date' } },
			},
		})
	);

	let requests = 0;
	let bytes = 0;
	let lines: string[] = [];
	let linesBytes = 0;
	const sendLines = async () => {
		if (lines.length === 0) return;
		const body = `${lines.join('\n')}\n`;
		const answer = (await (await send('POST', '/_bulk?filter_path=errors,items.*.error', body)).json()) as {
			errors: boolean;
			items?: unknown[];
		};
		if (answer.errors) {
			throw new Error(`OpenSearch could not store a document: ${JSON.stringify(answer.items?.slice(0, 3))}`);
		}
		requests += 1;
		bytes += linesBytes;
		lines = [];
		linesBytes = 0;
	};

	for (const page of archive.pages) {
		const pageTexts = texts[page.index % texts.length] ?? texts[0];
		if (!pageTexts) throw new Error('The archive has no texts');
		const documents: [string, string, object][] = [
			[SCALE_PAGES_INDEX, page.key, pageDocumentOf(page, pageTexts)],
			...snapshotDocumentsOf(page, pageTexts).map((document): [string, string, object] => [
				SCALE_SNAPSHOTS_INDEX,
				`${page.key}:${document.number}`,
				document,
			]),
		];
		for (const [index, id, document] of documents) {
			const pair = `${JSON.stringify({ index: { _index: index, _id: id } })}\n${JSON.stringify(document)}`;
			const pairBytes = Buffer.byteLength(pair) + 1;
			// oxlint-disable-next-line no-await-in-loop -- one request at a time, so that OpenSearch is not given more than it can take
			if (linesBytes + pairBytes > MOST_BYTES_IN_A_REQUEST) await sendLines();
			lines.push(pair);
			linesBytes += pairBytes;
		}
		if ((page.index + 1) % 1000 === 0) onProgress?.(page.index + 1);
	}
	await sendLines();

	await Promise.all(
		[SCALE_PAGES_INDEX, SCALE_SNAPSHOTS_INDEX].map((index) =>
			send('PUT', `/${index}/_settings`, JSON.stringify({ index: { refresh_interval: null } }))
		)
	);
	await send('POST', `/${SCALE_PAGES_INDEX},${SCALE_SNAPSHOTS_INDEX}/_refresh`);
	return {
		pages: archive.pages.length,
		snapshots: archive.snapshotCount,
		requests,
		bytes,
		milliseconds: Math.round(performance.now() - started),
	};
};

/**
 * Returns whether the two indices of the made-up archive are there with as many documents as the archive has: one for
 * each page, and one for each snapshot, of which `snapshotsWithLink()` have the link to page 0. `--keep` of
 * `scripts/measure.ts` measures on them again when they are. A made-up archive that was kept before the snapshots got
 * their links has no snapshot with the link, and is stored again.
 *
 * @example
 * After `storeScaleArchive(scaleArchive(2000, 800), …)`: `await isScaleArchiveStored(scaleArchive(2000, 800), …)` →
 * `true`, and `await isScaleArchiveStored(scaleArchive(2000, 30), …)` → `false`
 */
export const isScaleArchiveStored = async (archive: ScaleArchive, openSearch: ScaleOpenSearch): Promise<boolean> => {
	const send = openSearchClient(openSearch);
	const count = async (index: string, query?: object) => {
		const response = await send(
			query === undefined ? 'GET' : 'POST',
			`/${index}/_count`,
			query === undefined ? undefined : JSON.stringify({ query }),
			[404]
		);
		return response.status === 404 ? undefined : ((await response.json()) as { count: number }).count;
	};
	const [pages, snapshots, linking] = await Promise.all([
		count(SCALE_PAGES_INDEX),
		count(SCALE_SNAPSHOTS_INDEX),
		count(SCALE_SNAPSHOTS_INDEX, { term: { 'links.href': SCALE_LINKED_URL } }),
	]);
	return (
		pages === archive.pages.length && snapshots === archive.snapshotCount && linking === snapshotsWithLink(archive)
	);
};

/**
 * Deletes the two indices of the made-up archive, by their names. An index that is not there is no error.
 *
 * @example
 * `await deleteScaleArchive(scaleOpenSearchFromEnv())` → `_cat/indices` lists no index that starts with `viewer-scale-`
 */
export const deleteScaleArchive = async (openSearch: ScaleOpenSearch): Promise<void> => {
	const send = openSearchClient(openSearch);
	await Promise.all(
		[SCALE_PAGES_INDEX, SCALE_SNAPSHOTS_INDEX].map((index) => send('DELETE', `/${index}`, undefined, [404]))
	);
};
