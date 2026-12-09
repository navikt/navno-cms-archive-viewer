// node:test's test() returns a promise the runner tracks itself
/* oxlint-disable typescript/no-floating-promises */
// Tests of the load functions and the endpoints. They run with `node --test`, without Vite: a load function is a
// function of the event of a request, and it gets the archive from `locals`, so a test calls it with an event of its
// own. What SvelteKit does around the functions is not tested here: when it runs them, and what it shows for the error
// that one of them throws.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { isHttpError, isRedirect } from '@sveltejs/kit';
import { type Archive, createArchive, type PageSummary, type Entry } from '@navikt/navno-archive-client';
import { createPdfMaker, type PdfMaker } from '@navikt/navno-archive-client/pdf';
import type { LinkedFile } from '#lib/server/document.ts';
import type { Details } from '#lib/history.ts';
import { GET as getDocument } from '../src/routes/document/[key]/[number]/+server.ts';
import { GET as getExport } from '../src/routes/export/[key]/[number]/+server.ts';
import { GET as getFile } from '../src/routes/file/[id]/[name]/+server.ts';
import { GET as getCheck } from '../src/routes/internal/[check]/+server.ts';
import { load as loadPage } from '../src/routes/page/[key]/+layout.server.ts';
import { load as loadVersion } from '../src/routes/page/[key]/[[time]]/+page.server.ts';
import { fakeOpenSearch } from './fakeOpenSearch.ts';
import { FAKE_PDF, type FakePdfAnswer, fakePdfApp } from './fakePdfApp.ts';
import { documentsOf, KEYS, otherSnapshot, pageSnapshot, sampleDocuments } from './sampleArchive.ts';

const openSearch = fakeOpenSearch(sampleDocuments());
const archive = createArchive({
	url: 'http://opensearch.test',
	username: 'user',
	password: 'password',
	fetch: openSearch.fetch,
});

// Makes the parts of the event of a request that the load functions and the endpoints read
const event = (path: string, params: Record<string, string | undefined>, parent: object = {}, reader = archive) =>
	({
		params,
		url: new URL(path, 'http://viewer.test'),
		locals: { archive: reader },
		parent: async () => parent,
	}) as never;

type PageData = { page: PageSummary & { type?: string; lang?: string }; entries: Entry[] };

type VersionData = {
	number: number;
	on?: string;
	today: string;
	details?: Details;
	files?: LinkedFile[];
	linked?: { count: number; pages?: { key: string; url: string; title?: string; since: string; unbroken: boolean }[] };
	target?: string;
};

type PageDataWithExport = PageData & { canExport: boolean };

const page = async (key: string, reader = archive) =>
	(await loadPage(event(`/page/${key}`, { key }, {}, reader))) as PageData;

// Runs the load function of an entry. `path` is what comes after the key; a time in it is the parameter `time`.
const version = async (key: string, path: string, reader = archive) => {
	const time = /^\/([^?]+)/.exec(path)?.[1];
	return (await loadVersion(
		event(`/page/${key}${path}`, { key, time }, await page(key, reader), reader)
	)) as VersionData;
};

// The time in the URL of the entry with a number
const timeOf = async (key: string, number: number) =>
	(await page(key)).entries.find((entry) => entry.number === number)!.time;

// Asserts that a load function answers with a redirect to a URL
const assertRedirect = async (run: () => unknown, location: string) => {
	await assert.rejects(
		async () => run(),
		(thrown) => {
			assert.ok(isRedirect(thrown), 'expected a redirect');
			assert.equal(thrown.status, 307);
			assert.equal(thrown.location, location);
			return true;
		}
	);
};

// Asserts that a load function or an endpoint answers with an HTTP error
const assertHttpError = async (run: () => unknown, status: number, message: string) => {
	await assert.rejects(
		async () => run(),
		(error) => {
			assert.ok(isHttpError(error, status), `expected an HTTP error with the status ${status}`);
			assert.equal(error.body.message, message);
			return true;
		}
	);
};

describe('the load function of a page', () => {
	test('returns the page and its history, the newest entry first', async () => {
		const data = await page(KEYS.aap);

		assert.equal(data.page.key, KEYS.aap);
		assert.equal(data.page.title, 'Arbeidsavklaringspenger (AAP) - nav.no');
		assert.equal(data.entries.length, 39);
		assert.equal(data.entries[0]?.number, 39);
		assert.equal(data.entries[0]?.change, 'edited');
		assert.equal(data.entries[0]?.time, '2026-11-03T15:07:37Z');
		assert.equal(data.entries[1]?.until, '2026-11-03T15:07:37.045Z');
	});

	test('gives the page the type and the language of its newest version', async () => {
		const data = await page(KEYS.aap);

		assert.equal(data.page.type, 'no.nav.navno:content-page-with-sidemenus');
		assert.equal(data.page.lang, 'no');
	});

	test('takes the type and the language from the newest entry that is a page, when the page redirects now', async () => {
		const data = await page(KEYS.moved);

		assert.equal(data.page.status, 'redirect');
		assert.equal(data.page.type, 'no.nav.navno:content-page-with-sidemenus');
		assert.equal(data.page.lang, 'nn');
	});

	test('takes the type from the newest version, and has none when that version has none', async () => {
		// The second entry of the page is an article, and the fourth, the newest version, has no type
		const data = await page(KEYS.cycle);

		assert.equal(data.page.status, 'redirect');
		assert.equal('type' in data.page, false);
		assert.equal(data.page.lang, 'no');
	});

	test('gives a page that is removed now the title it had last', async () => {
		const data = await page(KEYS.removed);

		assert.equal(data.page.status, 'gone');
		assert.equal(data.page.title, 'Koronatiltakene er avsluttet - nav.no');
		assert.equal(data.entries[0]?.change, 'removed');
	});

	test('asks for the title a page had last only when the page has none now', async () => {
		openSearch.requests.length = 0;
		await page(KEYS.aap);
		assert.equal(openSearch.requests.length, 2);

		openSearch.requests.length = 0;
		await page(KEYS.removed);
		assert.equal(openSearch.requests.length, 3);
	});

	test('says that a version can be exported when the viewer has the PDF app', async () => {
		const pdf = createPdfMaker({ url: 'http://pdf.test', fetch: fakePdfApp().fetch });
		const withPdf = (await loadPage({
			params: { key: KEYS.aap },
			url: new URL(`/page/${KEYS.aap}`, 'http://viewer.test'),
			locals: { archive, pdf },
		} as never)) as PageDataWithExport;
		const withoutPdf = (await page(KEYS.aap)) as PageDataWithExport;

		assert.equal(withPdf.canExport, true);
		assert.equal(withoutPdf.canExport, false);
	});

	test('answers 404 for a key the archive has no page with', async () => {
		await assertHttpError(() => page('finnes-ikke:no'), 404, 'The archive has no page with this key.');
	});
});

// Runs the load function of the entry of the article, with a store of the bytes of files in `locals`
const withStore = async (path: string) => {
	const loaded = event(`/page/${KEYS.article}${path}`, { key: KEYS.article }, await page(KEYS.article)) as {
		locals: object;
	};
	loaded.locals = { archive, files: { read: async () => undefined } };
	return (await loadVersion(loaded as never)) as VersionData & { canOpenFiles?: boolean };
};

describe('the load function of an entry', () => {
	test('returns the newest entry when the URL has no time and no date', async () => {
		const data = await version(KEYS.aap, '');

		assert.equal(data.number, 39);
		assert.equal(data.on, undefined);
		assert.equal(data.details?.title, 'Arbeidsavklaringspenger (AAP) - nav.no');
		assert.equal(data.details?.version?.time, '2026-11-03T15:07:37.045Z');
		assert.match(data.details?.hash ?? '', /^1:[0-9a-f]{64}$/);
	});

	test('returns today as a date in Norway', async () => {
		assert.match((await version(KEYS.aap, '')).today, /^\d{4}-\d{2}-\d{2}$/);
	});

	test('returns the entry with the time in the URL', async () => {
		const time = await timeOf(KEYS.aap, 14);

		assert.equal((await version(KEYS.aap, `/${time}`)).number, 14);
	});

	test('returns the entry with the time when the URL has a time and a date, and does not use the date', async () => {
		const time = await timeOf(KEYS.aap, 14);
		const data = await version(KEYS.aap, `/${time}?on=2023-06-01`);

		assert.equal(data.number, 14);
		assert.equal(data.on, undefined);
	});

	test('returns the entry that was on the site on the date in the URL, and the date', async () => {
		const data = await version(KEYS.aap, '?on=2023-06-01');

		assert.equal(data.number, 15);
		assert.equal(data.on, '2023-06-01');
	});

	test('redirects a time with decimals to the time of the entry, and keeps the tab', async () => {
		await assertRedirect(
			() => version(KEYS.aap, '/2026-11-03T15:07:37.045Z?tab=files'),
			`/page/${KEYS.aap}/2026-11-03T15:07:37Z?tab=files`
		);
	});

	test('redirects a time between two entries to the entry that was in force then', async () => {
		await assertRedirect(() => version(KEYS.aap, '/2026-10-01T12:00:00Z'), `/page/${KEYS.aap}/2026-08-15T05:00:00Z`);
	});

	test('redirects a time with decimals to the time of the entry, and keeps the search', async () => {
		await assertRedirect(
			() => version(KEYS.aap, '/2026-11-03T15:07:37.045Z?tab=linked&search=q%3Daap%26page%3D2'),
			`/page/${KEYS.aap}/2026-11-03T15:07:37Z?tab=linked&search=q%3Daap%26page%3D2`
		);
	});

	test('redirects a date written as dd.mm.yyyy to the date as yyyy-mm-dd, with the tab and the search', async () => {
		await assertRedirect(
			() => version(KEYS.aap, '?on=27.11.2026&tab=files&search=q%3Daap'),
			`/page/${KEYS.aap}?on=2026-11-27&tab=files&search=q%3Daap`
		);
		await assertRedirect(() => version(KEYS.aap, '?on=1.6.2023'), `/page/${KEYS.aap}?on=2023-06-01`);
	});

	test('redirects a date with spaces around it to the date without them', async () => {
		await assertRedirect(() => version(KEYS.aap, '?on=+2023-06-01+'), `/page/${KEYS.aap}?on=2023-06-01`);
	});

	test('redirects a date of spaces only to the URL without a date, as an empty date', async () => {
		await assertRedirect(() => version(KEYS.aap, '?on=++&tab=files'), `/page/${KEYS.aap}?tab=files`);
	});

	test('redirects an empty date to the URL without a date, and keeps the search', async () => {
		await assertRedirect(() => version(KEYS.aap, '?on=&search='), `/page/${KEYS.aap}?search=`);
	});

	test('answers 404 for a date that is not a date, with the two sentences of the message', async () => {
		await assertHttpError(
			() => version(KEYS.aap, '?on=31.02.2026'),
			404,
			'“31.02.2026” is not a date. Write a date as dd.mm.yyyy, such as 27.11.2026.'
		);
		await assertHttpError(
			() => version(KEYS.aap, '?on=i+dag'),
			404,
			'“i dag” is not a date. Write a date as dd.mm.yyyy, such as 27.11.2026.'
		);
	});

	test('does not read the date when the URL has a time, also a date that is not a date', async () => {
		const time = await timeOf(KEYS.aap, 14);

		assert.equal((await version(KEYS.aap, `/${time}?on=31.02.2026`)).number, 14);
	});

	test('answers 404 for a number, which is not a time', async () => {
		await assertHttpError(
			() => version(KEYS.aap, '/14'),
			404,
			'The link does not end with a time. A link to a version ends with a time such as 2026-11-03T15:07:37Z.'
		);
	});

	test('answers 404 for a time before the first entry of the page', async () => {
		await assertHttpError(
			() => version(KEYS.aap, '/2021-01-01T00:00:00Z'),
			404,
			'The archive has nothing of this page from 1 January 2021 at 01:00 or earlier.'
		);
	});

	test('answers 404 for a date before the first entry of the page', async () => {
		await assertHttpError(
			() => version(KEYS.aap, '?on=2021-01-01'),
			404,
			'The archive has nothing of this page from 1 January 2021 or earlier.'
		);
	});

	test('answers 404 when the archive no longer has the snapshot of a version in the history, and says so', async () => {
		const reader: Archive = { ...archive, snapshot: async () => undefined };
		const message = 'The history lists this version, and the archive returned no snapshot for it.';

		await assertHttpError(() => version(KEYS.aap, '', reader), 404, message);
		await assertHttpError(() => version(KEYS.aap, '/2026-08-15T05:00:00Z', reader), 404, message);
		await assertHttpError(() => version(KEYS.aap, '?on=2023-06-01', reader), 404, message);
	});

	test('returns the files of the version only when the Files tab is open', async () => {
		assert.equal((await version(KEYS.article, '')).files, undefined);
		assert.equal((await version(KEYS.article, '?tab=files')).files?.length, 6);
		assert.equal((await version(KEYS.article, '?tab=source')).files, undefined);
	});

	test('says with the files whether they can be opened: only when the viewer has a store of the bytes', async () => {
		assert.equal((await withStore('?tab=files')).canOpenFiles, true);
		assert.equal(((await version(KEYS.article, '?tab=files')) as { canOpenFiles?: boolean }).canOpenFiles, false);
		assert.equal((await withStore('')).canOpenFiles, undefined);
		// The opened file is read by the components only
		assert.deepEqual(await withStore('?tab=files&file=x'), await withStore('?tab=files'));
	});

	test('returns the number of pages that linked to the page on the date, without the pages', async () => {
		const data = await version(KEYS.aap, '');

		assert.deepEqual(data.linked, { count: 2 });
	});

	test('asks for the pages that linked on the date that is shown', async () => {
		assert.deepEqual((await version(KEYS.aap, '?on=2024-01-01')).linked, { count: 1 });
		assert.deepEqual((await version(KEYS.aap, '?on=2021-12-31')).linked, { count: 0 });
	});

	test('returns the pages that linked to the page, with their URLs and titles, when the Linked from tab is open', async () => {
		const data = await version(KEYS.aap, '?tab=linked');

		assert.deepEqual(data.linked, {
			count: 2,
			pages: [
				{
					key: KEYS.table,
					url: 'https://www.nav.no/no/nav-og-samfunn/statistikk/tabell-8.personer-med-nedsatt-arbeidsevne',
					title: 'Tabell 8. Personer med nedsatt arbeidsevne - nav.no',
					since: '2020-08-14T12:19:09.859Z',
					unbroken: false,
				},
				{
					key: KEYS.live,
					url: 'https://www.nav.no/hjelpemidler/nn',
					title: 'Hjelpemiddel og tilrettelegging - nav.no',
					since: '2025-02-03T08:00:05.000Z',
					unbroken: true,
				},
			],
		});
	});

	test('lists the pages that linked to the URL that the version had, and not the URL that the page has now', async () => {
		const old = await version(KEYS.renamed, '/2023-01-10T09:00:00Z?tab=linked');
		const now = await version(KEYS.renamed, '?tab=linked');

		assert.equal(old.number, 1);
		assert.deepEqual(old.linked, {
			count: 1,
			pages: [
				{
					key: KEYS.linking,
					url: 'https://www.nav.no/lenkeside?visning=alle',
					title: 'Lenkeside - nav.no',
					since: '2022-11-01T09:00:00.000Z',
					unbroken: false,
				},
			],
		});
		assert.equal(now.number, 2);
		assert.deepEqual(now.linked, { count: 0, pages: [] });
	});

	test('reads the titles of the linking pages only when the Linked from tab is open', async () => {
		const parent = await page(KEYS.aap);

		openSearch.requests.length = 0;
		await loadVersion(event(`/page/${KEYS.aap}`, { key: KEYS.aap }, parent));
		// The snapshot, and the two searches of the linking pages
		assert.equal(openSearch.requests.length, 3);

		openSearch.requests.length = 0;
		await loadVersion(event(`/page/${KEYS.aap}?tab=linked`, { key: KEYS.aap }, parent));
		assert.equal(openSearch.requests.length, 4);
	});

	test('lists the first 100 pages that linked to a page, and counts them all', async () => {
		const url = 'https://www.nav.no/mange';
		const target = pageSnapshot({
			key: 'mange:no',
			number: 1,
			capturedAt: '2026-01-01T08:00:00.000Z',
			cause: 'sweep',
			url,
			title: 'Mange - nav.no',
			body: '<p>Mange lenker hit.</p>',
		});
		const linking = Array.from({ length: 101 }, (_, index) =>
			pageSnapshot({
				key: `lenker-${String(index).padStart(3, '0')}:no`,
				number: 1,
				capturedAt: '2026-01-01T08:00:00.000Z',
				cause: 'sweep',
				url: `https://www.nav.no/lenker-${index}`,
				title: `Lenker ${index} - nav.no`,
				body: '<p>Lenke.</p>',
				links: [url],
			})
		);
		const many = fakeOpenSearch(documentsOf([target, ...linking].map((snapshot) => ({ snapshots: [snapshot] }))));
		const reader = createArchive({ url: 'http://opensearch.test', username: 'u', password: 'p', fetch: many.fetch });

		const data = await version('mange:no', '?tab=linked', reader);

		assert.equal(data.linked?.count, 101);
		assert.equal(data.linked?.pages?.length, 100);
		assert.equal(data.linked?.pages?.[0]?.key, 'lenker-000:no');
		assert.equal(data.linked?.pages?.[99]?.key, 'lenker-099:no');
	});

	test('leaves out a linking page whose snapshot has no title in the archive any more', async () => {
		const reader: Archive = {
			...archive,
			snapshotTitles: async (snapshots) => (await archive.snapshotTitles(snapshots)).slice(1),
		};

		const data = await version(KEYS.aap, '?tab=linked', reader);

		assert.equal(data.linked?.count, 2);
		assert.deepEqual(
			data.linked?.pages?.map((linking) => linking.key),
			[KEYS.live]
		);
	});

	test('returns nothing but the number and the dates for a removal, and sends no request for it', async () => {
		const parent = await page(KEYS.table);
		openSearch.requests.length = 0;

		const data = (await loadVersion(
			event(`/page/${KEYS.table}/2026-12-04T09:15:00Z`, { key: KEYS.table, time: '2026-12-04T09:15:00Z' }, parent)
		)) as VersionData;

		assert.deepEqual(Object.keys(data).sort(), ['number', 'on', 'today']);
		assert.equal(data.number, 3);
		assert.deepEqual(openSearch.requests, []);
	});

	test('returns the page that a redirect goes to on the date, with one request', async () => {
		const parent = await page(KEYS.moved);
		openSearch.requests.length = 0;

		const data = (await loadVersion(event(`/page/${KEYS.moved}`, { key: KEYS.moved }, parent))) as VersionData;

		assert.equal(data.number, 2);
		assert.equal(data.target, KEYS.live);
		assert.equal(data.details, undefined);
		assert.equal(data.linked, undefined);
		assert.equal(openSearch.requests.length, 1);
	});

	test('looks for the page at the URL that the redirect went to, before the end of the date that is shown', async () => {
		const asked: [string, string][] = [];
		const reader: Archive = {
			...archive,
			pageWithUrl: async (url, before) => {
				asked.push([url, before]);
				return archive.pageWithUrl(url, before);
			},
		};

		await version(KEYS.moved, '', reader);
		await version(KEYS.moved, '?on=2026-01-01', reader);

		assert.deepEqual(asked, [
			['https://www.nav.no/hjelpemidler/nn', '2025-02-03T23:00:00.000Z'],
			['https://www.nav.no/hjelpemidler/nn', '2026-01-01T23:00:00.000Z'],
		]);
	});

	test('takes a redirect without a location to be a redirect to the URL of the page itself, and looks for no page', async () => {
		const asked: string[] = [];
		const reader: Archive = {
			...archive,
			versions: async (key) => (await archive.versions(key)).map(({ location: _location, ...fields }) => fields),
			pageWithUrl: async (url, before) => {
				asked.push(url);
				return archive.pageWithUrl(url, before);
			},
		};

		const data = await version(KEYS.moved, '', reader);

		assert.deepEqual(asked, []);
		assert.deepEqual(Object.keys(data).sort(), ['number', 'on', 'today']);
	});

	test('returns no page for a redirect to the URL of the page itself', async () => {
		const url = 'https://www.nav.no/sirkel';
		const snapshots = [
			pageSnapshot({
				key: 'sirkel:no',
				number: 1,
				capturedAt: '2026-01-01T08:00:00.000Z',
				cause: 'sweep',
				url,
				title: 'Sirkel - nav.no',
				body: '<p>Sirkel.</p>',
			}),
			otherSnapshot({
				key: 'sirkel:no',
				number: 2,
				capturedAt: '2026-02-01T08:00:00.000Z',
				cause: 'sweep',
				url,
				location: url,
			}),
		];
		const own = fakeOpenSearch(documentsOf([{ snapshots }]));
		const reader = createArchive({ url: 'http://opensearch.test', username: 'u', password: 'p', fetch: own.fetch });
		const parent = await page('sirkel:no', reader);
		own.requests.length = 0;

		const data = (await loadVersion(event('/page/sirkel:no', { key: 'sirkel:no' }, parent, reader))) as VersionData;

		assert.equal(data.number, 2);
		assert.equal('target' in data, false);
		// No request is sent to look for a page at the URL
		assert.deepEqual(own.requests, []);
	});

	test('returns no page for a redirect to a URL that the page itself had before', async () => {
		// The page that had the URL before the date is the page that redirects
		const reader: Archive = { ...archive, pageWithUrl: async () => KEYS.moved };

		const data = await version(KEYS.moved, '', reader);

		assert.equal(data.number, 2);
		assert.equal('target' in data, false);
	});

	test('returns no page for a redirect when no page had the URL before the end of the date', async () => {
		const reader: Archive = { ...archive, pageWithUrl: async () => undefined };

		const data = await version(KEYS.moved, '', reader);

		assert.equal('target' in data, false);
	});

	test('returns nothing of the content of the version, which the frame fetches', async () => {
		assert.doesNotMatch(JSON.stringify(await version(KEYS.aap, '')), /<main>|Sikrer deg inntekt/);
	});
});

const documentOfVersion = (key: string, number: string) =>
	getDocument(event(`/document/${key}/${number}`, { key, number })) as Promise<Response>;

describe('the endpoint of the document of a version', () => {
	test('answers with the archived page as an HTML document that runs no script', async () => {
		const response = await documentOfVersion(KEYS.aap, '1');

		assert.equal(response.status, 200);
		assert.equal(response.headers.get('content-type'), 'text/html; charset=utf-8');
		assert.match(
			response.headers.get('content-security-policy') ?? '',
			/^sandbox allow-same-origin; default-src 'none'/
		);
		assert.match(await response.text(), /^<!doctype html>.*401 350 kroner/s);
	});

	test('answers 404 for a version that is not a page, that the page does not have, or that is not a number', async () => {
		const message = 'The archive has no such version of the page.';
		await assertHttpError(() => documentOfVersion(KEYS.table, '3'), 404, message);
		await assertHttpError(() => documentOfVersion(KEYS.aap, '99'), 404, message);
		await assertHttpError(() => documentOfVersion(KEYS.aap, '1x'), 404, message);
		await assertHttpError(() => documentOfVersion(KEYS.aap, '01'), 404, message);
	});
});

// Asks the route of the export for a PDF, with a fake of the PDF app that answers as the test says. Without `answer`,
// the viewer has no PDF app.
const exportOf = async (
	key: string,
	number: string,
	{ answer, query = '', timeout }: { answer?: FakePdfAnswer | 'none'; query?: string; timeout?: number } = {}
) => {
	const app = fakePdfApp(answer === undefined || answer === 'none' ? {} : { answer });
	const pdf: PdfMaker | undefined =
		answer === 'none'
			? undefined
			: createPdfMaker({ url: 'http://pdf.test', fetch: app.fetch, ...(timeout === undefined ? {} : { timeout }) });
	const response = await getExport({
		params: { key, number },
		url: new URL(`/export/${key}/${number}${query}`, 'http://viewer.test'),
		locals: { archive, ...(pdf === undefined ? {} : { pdf }) },
	} as never);
	return { response, requests: app.requests };
};

// Asserts that the route answered with a sentence as plain text
const assertSentence = async (response: Response, status: number, text: string) => {
	assert.equal(response.status, status);
	assert.equal(response.headers.get('content-type'), 'text/plain; charset=utf-8');
	assert.equal(await response.text(), text);
};

describe('the endpoint of the PDF of a version', () => {
	test('answers with the PDF as a file to save, named by the path and the time of the version', async () => {
		const { response } = await exportOf(KEYS.aap, '39');

		assert.equal(response.status, 200);
		assert.equal(response.headers.get('content-type'), 'application/pdf');
		assert.equal(response.headers.get('content-disposition'), 'attachment; filename="aap_2026-11-03_1607.pdf"');
		assert.equal(response.headers.get('cache-control'), 'no-store');
		assert.equal(await response.text(), FAKE_PDF);
	});

	test('sends the PDF app the document of the version, and asks for a PDF/A only with pdfa=on', async () => {
		const plain = await exportOf(KEYS.aap, '39');
		const pdfa = await exportOf(KEYS.aap, '39', { query: '?pdfa=on' });
		const other = await exportOf(KEYS.aap, '39', { query: '?pdfa=yes' });

		assert.match(plain.requests[0]?.document ?? '', /<p class="export-line">Arbeidsavklaringspenger \(AAP\) · /);
		assert.equal(plain.requests[0]?.fields.stages, undefined);
		assert.equal(pdfa.requests[0]?.fields.stages, '[{"op":"remediate","profile":"PDF/A-2b"}]');
		assert.equal(other.requests[0]?.fields.stages, undefined);
	});

	test('answers 404 for what is not a number, a removal and a version the page does not have, and asks the PDF app nothing', async () => {
		for (const number of ['abc', '0', '01', '', '3']) {
			const key = number === '3' ? KEYS.table : KEYS.aap;
			// oxlint-disable-next-line no-await-in-loop -- one case at a time, so a failure names its case
			const { response, requests } = await exportOf(key, number === '' ? '99' : number);
			// oxlint-disable-next-line no-await-in-loop -- as above
			await assertSentence(response, 404, 'The archive has no page in this version to export.');
			assert.equal(requests.length, 0, `the requests for ${number}`);
		}
	});

	test('answers 503 when the viewer has no PDF app, before it reads the number', async () => {
		await assertSentence(
			(await exportOf(KEYS.aap, '39', { answer: 'none' })).response,
			503,
			'PDF export is not set up in this copy of the viewer.'
		);
		await assertSentence(
			(await exportOf(KEYS.aap, 'abc', { answer: 'none' })).response,
			503,
			'PDF export is not set up in this copy of the viewer.'
		);
	});

	test('answers 502 when the PDF app answers with an error, and logs what it answered', async (t) => {
		const logged = t.mock.method(console, 'error', () => {});

		const { response } = await exportOf(KEYS.aap, '39', { answer: { status: 500, text: 'Internal Server Error' } });

		await assertSentence(
			response,
			502,
			'The PDF could not be made: the PDF service answered with an error. Try again in a minute.'
		);
		assert.equal(logged.mock.callCount(), 1);
		assert.match(String(logged.mock.calls[0]?.arguments[0]), /The PDF app answered 500: Internal Server Error/);
	});

	test('answers 502 when the PDF app can not be reached', async (t) => {
		t.mock.method(console, 'error', () => {});

		await assertSentence(
			(await exportOf(KEYS.aap, '39', { answer: 'unreachable' })).response,
			502,
			'The PDF could not be made: the PDF service did not answer. Try again in a minute.'
		);
	});

	test('answers 504 when the PDF app has not answered in time', async (t) => {
		t.mock.method(console, 'error', () => {});

		await assertSentence(
			(await exportOf(KEYS.aap, '39', { answer: 'hang', timeout: 50 })).response,
			504,
			'The PDF could not be made in 50 milliseconds. Try again in a minute.'
		);
	});

	test('lets another error through, for SvelteKit to answer 500', async () => {
		const broken = { ...archive, stylesheet: async () => Promise.reject(new Error('OpenSearch answered 500')) };
		const pdf = createPdfMaker({ url: 'http://pdf.test', fetch: fakePdfApp().fetch });

		await assert.rejects(
			async () =>
				getExport({
					params: { key: KEYS.aap, number: '39' },
					url: new URL(`/export/${KEYS.aap}/39`, 'http://viewer.test'),
					locals: { archive: broken, pdf },
				} as never),
			/OpenSearch answered 500/
		);
	});
});

// The id of the first file of the article in the sample archive, a PDF, and the record of it
const PDF_RECORD = Object.values(sampleDocuments()['ingestion-files-v1']).find(
	(record) => record.name === '201908-mottakere.pdf'
)!;

// Asks the route of a file, with a store in memory that has the bytes of the PDF, or without a store
const fileOf = async (
	id: string,
	name: string,
	{ query = '', store = true }: { query?: string; store?: boolean } = {}
) => {
	const reads: string[] = [];
	const files = {
		read: async (object: string) => {
			reads.push(object);
			return new TextEncoder().encode('Sample bytes in place of 201908-mottakere.pdf');
		},
	};
	const response = await getFile({
		params: { id, name },
		url: new URL(`/file/${id}/${name}${query}`, 'http://viewer.test'),
		locals: { archive, ...(store ? { files } : {}) },
	} as never);
	return { response, reads };
};

describe('the endpoint of a file', () => {
	test('answers with the bytes of the file, inline for a PDF, under the name of the record', async () => {
		const { response, reads } = await fileOf(String(PDF_RECORD.id), 'another-name.html');

		assert.equal(response.status, 200);
		assert.equal(response.headers.get('content-type'), 'application/pdf');
		assert.equal(response.headers.get('content-disposition'), 'inline; filename="201908-mottakere.pdf"');
		assert.equal(await response.text(), 'Sample bytes in place of 201908-mottakere.pdf');
		assert.deepEqual(reads, [`files/${String(PDF_RECORD.sha256)}.pdf`]);
	});

	test('answers with the file to save with ?download, also when it has no value', async () => {
		for (const query of ['?download', '?download=', '?download=1']) {
			// oxlint-disable-next-line no-await-in-loop -- one case at a time
			const { response } = await fileOf(String(PDF_RECORD.id), '201908-mottakere.pdf', { query });
			assert.equal(response.headers.get('content-type'), 'application/octet-stream', query);
			assert.equal(response.headers.get('content-disposition'), 'attachment; filename="201908-mottakere.pdf"');
		}
	});

	test('answers 404 for a file that the archive does not have', async () => {
		const { response } = await fileOf('dd43500e-b26c-4b88-bdaf-1038b63c7ef9:missing', 'mangler.pdf');
		await assertSentence(
			response,
			404,
			"The archive doesn't have this file. The page linked to it, and the archive has only the link."
		);
	});

	test('answers 503 without a store, and reads nothing', async () => {
		const { response, reads } = await fileOf(String(PDF_RECORD.id), '201908-mottakere.pdf', { store: false });
		await assertSentence(response, 503, "Files can't be opened in this copy of the viewer.");
		assert.deepEqual(reads, []);
	});
});

const check = (name: string) => getCheck(event(`/internal/${name}`, { check: name })) as Response;

describe('the endpoints that Nais asks', () => {
	test('answer 200 at /internal/alive and at /internal/ready', async () => {
		assert.equal(check('alive').status, 200);
		assert.equal(check('ready').status, 200);
		assert.equal(await check('alive').text(), 'OK');
	});

	test('answer 404 for anything else under /internal', async () => {
		await assertHttpError(() => check('metrics'), 404, 'Not found');
	});
});
