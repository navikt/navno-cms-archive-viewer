// node:test's test() returns a promise the runner tracks itself
/* oxlint-disable typescript/no-floating-promises */
// Tests of the HTML that the server sends for the screens of a page. `node --test` can't compile a component, so these
// tests start the built app: `build/handler.js` is its request handler. `pnpm test:app` builds the app first, so the
// tests never run against a build from before a change. The app reads the sample archive from the fake OpenSearch,
// which gets a port of its own here, because the app makes its reader with the `fetch` of Node.
//
// The app makes its PDFs with the fake of the PDF app, which gets a port of its own too. It reads the bytes of the
// files from a directory that the tests write: `ARCHIVE_BUCKET` names it.
//
// What the script does in the browser is not tested here: that the reference is copied, that Escape closes the box,
// that a year opens, that a link with `data-sveltekit-reset="false"` keeps the focus and the scroll position, and that
// the dialog "Export as PDF" fetches the PDF and saves it.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { dateInNorway, longDate } from '#lib/format.ts';
import { fileHref } from '#lib/links.ts';
import { fakeOpenSearch } from '../fakeOpenSearch.ts';
import { FAKE_PDF, fakePdfApp } from '../fakePdfApp.ts';
import { documentsOf, KEYS, pageSnapshot, sampleDocuments } from '../sampleArchive.ts';

type Handler = (request: IncomingMessage, response: ServerResponse, next: () => void) => void;

const listen = (server: Server) =>
	new Promise<number>((resolve) => {
		server.listen(0, '127.0.0.1', () => resolve((server.address() as AddressInfo).port));
	});

// Answers the requests of the app from the fake OpenSearch. A test can add documents to `documents` for a while: the
// fake reads them at each request.
const documents = sampleDocuments();
const openSearch = fakeOpenSearch(documents);
// A part of a path that the server answers 500 for while a test sets it, as OpenSearch answers when it fails
let failing: string | undefined;
const openSearchServer = createServer(async (request, response) => {
	if (failing !== undefined && request.url?.includes(failing)) {
		response.writeHead(500, { 'content-type': 'application/json' });
		response.end('{}');
		return;
	}
	const chunks: Buffer[] = [];
	for await (const chunk of request) chunks.push(chunk as Buffer);
	const body = Buffer.concat(chunks).toString();
	const answer = await openSearch.fetch(`http://opensearch.test${request.url}`, {
		method: request.method ?? 'GET',
		headers: request.headers as Record<string, string>,
		...(body ? { body } : {}),
	});
	response.writeHead(answer.status, { 'content-type': 'application/json' });
	response.end(await answer.text());
});

// Answers the requests of the app to the PDF app from the fake, which records them
const pdfApp = fakePdfApp();
const pdfAppServer = createServer(async (request, response) => {
	const chunks: Buffer[] = [];
	for await (const chunk of request) chunks.push(chunk as Buffer);
	const answer = await pdfApp.fetch(`http://pdf.test${request.url}`, {
		method: request.method ?? 'GET',
		headers: request.headers as Record<string, string>,
		body: Buffer.concat(chunks),
	});
	response.writeHead(answer.status, { 'content-type': answer.headers.get('content-type') ?? 'text/plain' });
	response.end(Buffer.from(await answer.arrayBuffer()));
});

// The path of the built app. It is put together here, so that TypeScript doesn't look for the types of a file that
// `pnpm build` makes.
const HANDLER = new URL('../../build/handler.js', import.meta.url).href;

let handler: Handler | undefined;
const app = createServer((request, response) => {
	handler?.(request, response, () => {
		response.statusCode = 404;
		response.end();
	});
});
let origin = '';

// The directory that stands in for the bucket. It has the bytes of the five files that the sample archive has a record
// of, each under the name of its object, as the ingester names it.
let bucket = '';
const writeBucket = async () => {
	bucket = await mkdtemp(join(tmpdir(), 'viewer-app-bucket-'));
	await mkdir(join(bucket, 'files'));
	for (const record of Object.values(documents['ingestion-files-v1'] ?? {})) {
		const name = String(record.name);
		// oxlint-disable-next-line no-await-in-loop -- five small files
		await writeFile(
			join(bucket, 'files', `${String(record.sha256)}${extname(name).toLowerCase()}`),
			`Sample bytes in place of ${name}`
		);
	}
};

before(async () => {
	await writeBucket();
	process.env.ARCHIVE_BUCKET = bucket;
	process.env.OPEN_SEARCH_URI = `http://127.0.0.1:${await listen(openSearchServer)}`;
	process.env.OPEN_SEARCH_USERNAME = 'user';
	process.env.OPEN_SEARCH_PASSWORD = 'password';
	process.env.PDF_GENERATOR_URL = `http://127.0.0.1:${await listen(pdfAppServer)}`;
	origin = `http://127.0.0.1:${await listen(app)}`;
	// Without ORIGIN, the built app takes its protocol to be https. The app reads it when it is imported.
	process.env.ORIGIN = origin;
	({ handler } = (await import(HANDLER)) as { handler: Handler });
});

after(async () => {
	await rm(bucket, { recursive: true, force: true });
	app.close();
	openSearchServer.close();
	pdfAppServer.close();
});

const get = (path: string) => fetch(`${origin}${path}`, { redirect: 'manual' });

// The HTML of a screen, after it is checked that the server answered 200
const htmlOf = async (path: string) => {
	const response = await get(path);
	assert.equal(response.status, 200, `the status of ${path}`);
	return response.text();
};

// Asserts that the HTML has each text
const assertHas = (html: string, ...texts: string[]) => {
	for (const text of texts) assert.ok(html.includes(text), `expected the HTML to have ${JSON.stringify(text)}`);
};

// Asserts that the HTML has none of the texts
const assertHasNot = (html: string, ...texts: string[]) => {
	for (const text of texts) assert.ok(!html.includes(text), `expected the HTML not to have ${JSON.stringify(text)}`);
};

// The text of each element whose first class is a class, without the comments that Svelte writes for its blocks, and with each run of
// whitespace as one space
const textsOf = (html: string, className: string) =>
	[...html.matchAll(new RegExp(`<(\\w+)[^>]*class="${className}(?: [^"]*)?"[^>]*>([\\s\\S]*?)</\\1>`, 'g'))].map(
		(match) =>
			(match[2] ?? '')
				.replaceAll(/<!--[\s\S]*?-->/g, '')
				.replaceAll(/<[^>]+>/g, '')
				.replaceAll(/\s+/g, ' ')
				.trim()
	);

// The links to the entries of a page in its history, in their order. Each keeps the focus and the scroll position.
const entryLinksOf = (html: string) =>
	[...html.matchAll(/<a class="entry" href="([^"]+)" data-sveltekit-reset="false"( aria-current="true")?/g)].map(
		(match) => ({
			href: match[1] ?? '',
			current: match[2] !== undefined,
		})
	);

describe('a page with a long history', () => {
	test('shows the newest version with the title, the history, the bar, the frame and the Source tab', async () => {
		const html = await htmlOf(`/page/${KEYS.aap}`);

		assertHas(
			html,
			'<h1>Arbeidsavklaringspenger (AAP)</h1>',
			'On the site now',
			'Product page · Bokmål · 39 versions since May 2021',
			'Open on nav.no today',
			'The page as it was on 5 December 2026',
			'In force from 3 November 2026 at 16:07. Still on the site: last checked 5 December 2026 at 02:11.',
			`src="/document/${KEYS.aap}/39"`,
			'Linked from (2)',
			'Where this version comes from',
			'From 3 Nov 2026, 16:07. Still on the site.',
			'5 Dec 2026, 02:11, and found unchanged',
			'The page was edited and published. Stored from the history of the CMS.',
			'baf59cae-6de9-48fb-b8fb-4d873a275112</dd>',
			'Saved 3 Nov 2026, 16:07',
			'<dt>Checksum of the content</dt>',
			'Each entry is the time the page changed. All times are Norwegian time.',
			'<title>Arbeidsavklaringspenger (AAP), 3 Nov 2026, 16:07 · CMS archive</title>'
		);
		assertHasNot(html, 'version 39', 'Sikrer deg inntekt');
	});

	test('lists every entry as a link with its time, and marks the newest', async () => {
		const links = entryLinksOf(await htmlOf(`/page/${KEYS.aap}`));

		assert.equal(links.length, 39);
		for (const { href } of links) assert.match(href, /^\/page\/[^/]+\/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
		assert.deepEqual(links[0], { href: `/page/${KEYS.aap}/2026-11-03T15:07:37Z`, current: true });
		assert.equal(links.filter(({ current }) => current).length, 1);
	});

	test('writes the second line of the shown entry with its note, and the count of the oldest year with its first day', async () => {
		const html = await htmlOf(`/page/${KEYS.aap}`);

		assert.equal(textsOf(html, 'entry-change')[0], 'The page was edited · still on the site');
		assert.equal(textsOf(html, 'entry-note')[0], 'shown now');
		assert.equal(textsOf(html, 'year-count').at(-1), '5 versions, the first on 10 May');
		assert.equal(textsOf(html, 'year-count')[0], '6 versions');
	});

	test('has the reference of the version, with the origin of the app', async () => {
		const html = await htmlOf(`/page/${KEYS.aap}`);

		assertHas(
			html,
			'Copy reference',
			[
				'Arbeidsavklaringspenger (AAP)',
				'https://www.nav.no/aap',
				'',
				'In force from 3 November 2026 at 16:07 (Norwegian time). Still on the site when it was last checked, 5 December 2026 at 02:11.',
				'',
				'Archived version:',
				`${origin}/page/${KEYS.aap}/2026-11-03T15:07:37Z`,
				'',
				'Stored from the history of the CMS.',
				'Checksum of the content:',
			].join('\n'),
			'The link opens this version again, also after the page has changed.'
		);
	});

	test('shows the page as it was on a date, with the entry of that date marked', async () => {
		const html = await htmlOf(`/page/${KEYS.aap}?on=2023-06-01`);
		const current = entryLinksOf(html).filter((link) => link.current);

		assertHas(html, 'The page as it was on 1 June 2023', 'value="01.06.2023"');
		assert.equal(current.length, 1);
		// Version 15 of the history, from 21 May 2023
		assert.equal(current[0]?.href, `/page/${KEYS.aap}/2023-05-21T06:00:00Z`);
	});

	test('shows a date after today as today, and keeps the date in the field', async () => {
		const today = dateInNorway(Date.now());
		const html = await htmlOf(`/page/${KEYS.aap}?on=2099-01-01`);

		assertHas(html, `The page as it was on ${longDate(today)}`, 'value="01.01.2099"');
	});

	test('lists the pages that linked to it on the date, each a link to that page on the same date', async () => {
		const html = await htmlOf(`/page/${KEYS.aap}?tab=linked`);

		assertHas(
			html,
			'Pages that linked to this page on 5 December 2026.',
			`href="/page/${KEYS.table}?on=2026-12-05"`,
			`href="/page/${KEYS.live}?on=2026-12-05"`
		);
		assert.deepEqual(textsOf(html, 'linked-row'), [
			'Tabell 8. Personer med nedsatt arbeidsevne www.nav.no/no/nav-og-samfunn/statistikk/tabell-8.personer-med-nedsatt-arbeidsevne Has linked here, with breaks, since 14 Aug 2020',
			'Hjelpemiddel og tilrettelegging www.nav.no/hjelpemidler/nn Has linked here since 3 Feb 2025',
		]);
	});

	test('says when no page linked to it on the date', async () => {
		const html = await htmlOf(`/page/${KEYS.aap}?on=2021-12-31&tab=linked`);

		assertHas(html, 'Linked from (0)', 'No page in the archive linked to this page on 31 December 2021.');
	});

	test('shows an older version opened by its time with the time of day, and without the last check', async () => {
		const html = await htmlOf(`/page/${KEYS.aap}/2026-08-15T05:00:00Z`);

		assertHas(
			html,
			'The page as it was on 15 August 2026 at 07:00',
			'In force from 15 August 2026 at 07:00 to 3 November 2026 at 16:07.',
			'From 15 Aug 2026, 07:00 to 3 Nov 2026, 16:07',
			'Shared content on the page was changed. Stored from the history of the CMS.'
		);
		assertHasNot(html, 'Last checked', 'last checked');
	});

	test('links Older, Newer and Today to their entries, and keeps the tab', async () => {
		const html = await htmlOf(`/page/${KEYS.aap}/2026-08-15T05:00:00Z?tab=files`);

		assertHas(
			html,
			`<a class="button button-older" href="/page/${KEYS.aap}/2026-07-01T05:00:00Z?tab=files" data-sveltekit-reset="false">`,
			`<a class="button button-newer" href="/page/${KEYS.aap}/2026-11-03T15:07:37Z?tab=files" data-sveltekit-reset="false">`,
			`<a class="button" href="/page/${KEYS.aap}?tab=files" data-sveltekit-reset="false">Today</a>`
		);
	});

	test('draws Newer off for the newest entry', async () => {
		assertHas(await htmlOf(`/page/${KEYS.aap}`), '<span class="button button-newer button-off">');
	});
});

describe('a page that was removed and published again', () => {
	test('shows the removal with the notice of screen 5, its links and its one tab', async () => {
		const html = await htmlOf(`/page/${KEYS.table}/2026-12-04T09:15:00Z`);

		assertHas(
			html,
			'On 4 December 2026 at 10:15 this page was not on nav.no',
			'Removed on 4 December 2026 at 10:15. Published again on 5 December 2026 at 08:30.',
			'There is no page to show for this date',
			'For 22 hours the URL answered “not found”. The archive has the page as it was before it was removed, and as it was when it was published again.',
			`href="/page/${KEYS.table}/2021-06-03T14:01:31Z"`,
			'In force 3 Jun 2021 – 4 Dec 2026',
			`href="/page/${KEYS.table}/2026-12-05T07:30:00Z"`,
			'In force since 5 Dec 2026',
			'Where this entry comes from',
			'Not on the site',
			'From 4 Dec 2026, 10:15 to 5 Dec 2026, 08:30',
			'The CMS reported a change, and nav.no answered “not found” for the URL.',
			'An entry for a removal or a redirect has no content, so it has no checksum and no version in the CMS.',
			'b9d9573f-5ca4-46e0-aad6-d1e0b3d17a0a</dd>',
			'4 entries',
			'The link opens this entry again, also after the page has changed.',
			'Archived entry:',
			'<p class="source-note">',
			'class="entry-change entry-change-removed"'
		);
		assertHasNot(html, '<iframe', 'Files (', 'Linked from (', 'Version in the CMS', 'Checksum of the content');
		assert.deepEqual(textsOf(html, 'two-line-link'), [
			'The last version before it was removed In force 3 Jun 2021 – 4 Dec 2026',
			'The first version after In force since 5 Dec 2026',
		]);
		assert.deepEqual(textsOf(html, 'entry-change'), [
			'Published again, with changes',
			'Removed from nav.no · 22 hours',
			'The page was edited',
			'The first version in the archive',
		]);
	});

	test('draws the bar of a removal grey', async () => {
		assertHas(await htmlOf(`/page/${KEYS.table}/2026-12-04T09:15:00Z`), 'class="shown shown-removed"');
	});

	test('shows the removal on a date as the page on that date', async () => {
		const html = await htmlOf(`/page/${KEYS.table}?on=2026-12-04`);

		assertHas(html, 'On 4 December 2026 this page was not on nav.no');
	});

	test('shows the Source tab of a removal whatever tab the URL has', async () => {
		const html = await htmlOf(`/page/${KEYS.table}/2026-12-04T09:15:00Z?tab=files`);

		assertHas(html, 'Where this entry comes from');
		assertHasNot(html, 'The files that this version of the page linked to');
	});

	test('shows the version that was captured live after the removal', async () => {
		const html = await htmlOf(`/page/${KEYS.table}`);

		assertHas(
			html,
			'The CMS reported a change, and the archive fetched the page from nav.no.',
			'Not recorded. A page that is fetched from nav.no does not have the id of its version.',
			'Stored when the CMS reported a change.'
		);
	});
});

describe('a page that redirects', () => {
	test('shows the redirect with the URL it goes to, and links to the page there and to the last version', async () => {
		const html = await htmlOf(`/page/${KEYS.moved}`);

		assertHas(
			html,
			'Redirects since 3 Feb 2025',
			'On 3 February 2025 this URL sent visitors to another page',
			'It has redirected since 3 February 2025 at 09:00.',
			'The page that visitors were sent to has a history of its own in the archive.',
			`<a class="dark-link" href="/page/${KEYS.live}?on=2025-02-03">Open that page as it was on 3 February 2025</a>`,
			`href="/page/${KEYS.moved}/2023-02-02T09:41:00Z">The last version before the redirect</a>`,
			'Nynorsk',
			'2 entries since February 2023',
			'Redirects to www.nav.no/hjelpemidler/nn',
			'class="entry-change entry-change-redirected"',
			'Has redirected to https://www.nav.no/hjelpemidler/nn since 3 February 2025 at 09:00 (Norwegian time).'
		);
		assert.deepEqual(
			textsOf(html, 'not-on-site').map((text) => text.slice(0, 51)),
			['The URL redirects to www.nav.no/hjelpemidler/nn The']
		);
		assertHasNot(html, 'Open on nav.no today', '<iframe', 'Last checked');
	});
});

describe('a page that only the ingester has stored', () => {
	test('shows the newest version without a last check, with the note of the three reasons', async () => {
		const html = await htmlOf(`/page/${KEYS.live}`);

		assertHas(
			html,
			'In force from 5 December 2026 at 09:14. Still on the site.',
			'From 5 Dec 2026, 09:14. Still on the site.',
			'The CMS reported a change, and the archive fetched the page from nav.no.',
			'Not recorded. A page that is fetched from nav.no does not have the id of its version.',
			'The three reasons a version is stored: the CMS reported a change, the nightly check found a change, or the version was in the history of the CMS.',
			'c2f1a6b0-7d3e-4f58-9a1b-6e4d2c8f0a37</dd>',
			'<p class="source-note source-note-line">'
		);
		assertHasNot(html, 'Last checked', 'last checked', 'Saved ');
		assert.deepEqual(textsOf(html, 'entry-change'), [
			'The page changed · still on the site',
			'The first version in the archive',
		]);
	});
});

describe('a page that is removed now', () => {
	test('shows the removal with one link, to the last version', async () => {
		const html = await htmlOf(`/page/${KEYS.removed}`);

		assertHas(
			html,
			'Removed 1 Sep 2022',
			'The URL has answered “not found” since then. The archive has the page as it was before it was removed.',
			'Removed on 1 September 2022 at 08:00.',
			'The page was unpublished in the CMS. Stored from the history of the CMS.',
			'<h1>Koronatiltakene er avsluttet</h1>'
		);
		assert.deepEqual(textsOf(html, 'two-line-link'), [
			'The last version before it was removed In force 1 Apr 2022 – 1 Sep 2022',
		]);
		assertHasNot(html, 'Open on nav.no today');
	});
});

describe('the files of a version', () => {
	test('lists each file with its kind and size, or that the archive does not have it, and nothing opened', async () => {
		const html = await htmlOf(`/page/${KEYS.article}?tab=files`);

		assertHas(
			html,
			'Files (6)',
			'The files that this version of the page linked to, as they were then.',
			'PDF · 45 bytes',
			'Not in the archive. The page linked to it, and the archive has only the link.',
			'class="file-row file-missing"'
		);
		assertHasNot(html, 'SHA-256', '<iframe class="file-preview"', 'Close</a>', "Files can't be opened");
		assert.equal(textsOf(html, 'file-name').length, 6);
	});

	test('says when a version linked to no files', async () => {
		const html = await htmlOf(`/page/${KEYS.aap}?tab=files`);

		assertHas(html, 'Files (0)', 'This version of the page linked to no files.');
	});
});

// The record of a file of the article, by its name
const recordOf = (name: string) => {
	const found = Object.values(documents['ingestion-files-v1'] ?? {}).find((record) => record.name === name);
	assert.ok(found, name);
	return { id: String(found.id), name, sha256: String(found.sha256) };
};

// The rows of the Files tab, each as its HTML
const rowsOf = (html: string) =>
	[...html.matchAll(/<li class="file-row[^"]*">([\s\S]*?)<\/li>/g)].map((match) => match[0]);

describe('opening a file in the Files tab', () => {
	const ARTICLE = `/page/${KEYS.article}/2019-12-01T19:46:03Z`;
	const PDF = recordOf('201908-mottakere.pdf');
	const EXCEL = recordOf('201908-mottakere.xlsx');
	// The fifth file is not an attachment in the CMS, so its id is its URL
	const BY_URL = recordOf('tall.pdf');
	const MISSING = 'dd43500e-b26c-4b88-bdaf-1038b63c7ef9';
	// The link that opens a file, as the HTML writes it in an attribute
	const openHref = (query: string, id: string) =>
		`${ARTICLE}?${query.replaceAll('&', '&amp;')}&amp;file=${encodeURIComponent(id)}`;

	test('links each stored file to the page with the file opened, with Preview on a PDF and Download on each', async () => {
		const rows = rowsOf(await htmlOf(`${ARTICLE}?tab=files`));

		assert.equal(rows.length, 6);
		const [pdf, excel, , , byUrl, missing] = rows as [string, string, string, string, string, string];
		assertHas(
			pdf,
			`<a class="file-name" href="${openHref('tab=files', PDF.id)}" data-file="${PDF.id}" ${RESET}>201908-mottakere.pdf (pdf)</a>`,
			`<a href="${openHref('tab=files', PDF.id)}" ${RESET}>Preview</a>`,
			`<a href="${fileHref(PDF.id, PDF.name, { download: true })}" download="">Download</a>`
		);
		assertHas(
			excel,
			`href="${openHref('tab=files', EXCEL.id)}"`,
			`<a href="${fileHref(EXCEL.id, EXCEL.name, { download: true })}" download="">Download</a>`
		);
		assertHasNot(excel, 'Preview');
		assertHas(byUrl, `data-file="${BY_URL.id}"`, '>Preview</a>', '>Download</a>');
		assertHas(missing, 'Not in the archive. The page linked to it, and the archive has only the link.');
		assertHasNot(missing, '<a ');
		assert.deepEqual(
			rows.map((row) => countOf(row, '>Preview</a>')),
			[1, 0, 1, 0, 1, 0]
		);
		assert.deepEqual(
			rows.map((row) => countOf(row, '>Download</a>')),
			[1, 1, 1, 1, 1, 0]
		);
	});

	test('keeps the tab, the date and the search in the link that opens a file', async () => {
		const SEARCH = 'search=q%3Ddagpenger%26page%3D2';
		const onDate = await htmlOf(`/page/${KEYS.article}?on=2020-01-01&tab=files&${SEARCH}`);
		const atTime = await htmlOf(`${ARTICLE}?tab=files&${SEARCH}`);

		assertHas(
			onDate,
			`href="/page/${KEYS.article}?on=2020-01-01&amp;tab=files&amp;${SEARCH}&amp;file=${encodeURIComponent(PDF.id)}"`
		);
		assertHas(atTime, `href="${openHref(`tab=files&${SEARCH}`, PDF.id)}"`);
	});

	test('shows the SHA-256 and the preview of an opened PDF, with Close to the page without the file', async () => {
		const html = await htmlOf(`${ARTICLE}?tab=files&file=${encodeURIComponent(PDF.id)}`);
		const [pdf, excel] = rowsOf(html) as [string, string];

		assertHas(
			pdf,
			'<li class="file-row file-open">',
			`<a class="file-name" href="${openHref('tab=files', PDF.id)}" data-file="${PDF.id}" ${RESET} aria-current="true">`,
			`<a href="${ARTICLE}?tab=files" ${RESET}>Close</a>`,
			'<dt>SHA-256</dt>',
			`<dd class="mono">${PDF.sha256}</dd>`,
			`<iframe class="file-preview" src="${fileHref(PDF.id, PDF.name)}" title="Preview of 201908-mottakere.pdf (pdf)">`
		);
		assertHasNot(excel, 'SHA-256', 'Close');
		assert.equal(countOf(html, '<iframe class="file-preview"'), 1);
	});

	test('shows the SHA-256 of an opened file that is not a PDF, and no preview', async () => {
		const html = await htmlOf(`${ARTICLE}?tab=files&file=${encodeURIComponent(EXCEL.id)}`);

		assertHas(rowsOf(html)[1] ?? '', '<dt>SHA-256</dt>', `<dd class="mono">${EXCEL.sha256}</dd>`, '>Close</a>');
		assertHasNot(html, '<iframe class="file-preview"', 'Too large to preview');
	});

	test('opens nothing for a file that the archive does not have, or that the version does not link to', async () => {
		for (const id of [`${MISSING}:${'0'.repeat(40)}`, 'finnes-ikke']) {
			// oxlint-disable-next-line no-await-in-loop -- one case at a time
			const html = await htmlOf(`${ARTICLE}?tab=files&file=${encodeURIComponent(id)}`);
			assertHasNot(html, 'SHA-256', '>Close</a>', 'file-open', '<iframe class="file-preview"');
		}
	});

	test('says that a PDF over the limit is too large to preview, and offers Download only', async () => {
		const files = documents['ingestion-files-v1'] ?? {};
		const record = Object.values(files).find((other) => other.name === PDF.name)!;
		const size = record.size;
		record.size = 31_200_000;
		try {
			const closed = rowsOf(await htmlOf(`${ARTICLE}?tab=files`))[0] ?? '';
			const opened = await htmlOf(`${ARTICLE}?tab=files&file=${encodeURIComponent(PDF.id)}`);

			assertHas(closed, 'PDF · 31.2 MB', '>Download</a>');
			assertHasNot(closed, '>Preview</a>');
			assertHas(opened, 'Too large to preview here (31.2 MB). Download it to open it.', '<dt>SHA-256</dt>');
			assertHasNot(opened, '<iframe class="file-preview"');
		} finally {
			record.size = size;
		}
	});

	test('answers a file with its bytes, inline for a PDF and to save with ?download, also for an id that is a URL', async () => {
		const inline = await get(fileHref(PDF.id, PDF.name));
		const download = await get(fileHref(PDF.id, PDF.name, { download: true }));
		const byUrl = await get(fileHref(BY_URL.id, BY_URL.name));

		assert.equal(inline.status, 200);
		assert.equal(inline.headers.get('content-type'), 'application/pdf');
		assert.equal(inline.headers.get('content-disposition'), 'inline; filename="201908-mottakere.pdf"');
		assert.equal(inline.headers.get('content-security-policy'), "sandbox; default-src 'none'");
		assert.equal(inline.headers.get('x-content-type-options'), 'nosniff');
		assert.equal(await inline.text(), 'Sample bytes in place of 201908-mottakere.pdf');
		assert.equal(download.status, 200);
		assert.equal(download.headers.get('content-type'), 'application/octet-stream');
		assert.equal(download.headers.get('content-disposition'), 'attachment; filename="201908-mottakere.pdf"');
		assert.equal(
			createHash('sha256')
				.update(Buffer.from(await download.arrayBuffer()))
				.digest('hex'),
			PDF.sha256
		);
		assert.equal(byUrl.status, 200);
		assert.equal(await byUrl.text(), 'Sample bytes in place of tall.pdf');
	});
});

describe('the Files tab without ARCHIVE_BUCKET', () => {
	test('lists the files without links, says why, opens nothing, and answers a file with 503', async () => {
		const other = await startWithout('ARCHIVE_BUCKET');
		try {
			const id = Object.values(documents['ingestion-files-v1'] ?? {}).find(
				(record) => record.name === '201908-mottakere.pdf'
			)!.id;
			const path = `/page/${KEYS.article}/2019-12-01T19:46:03Z?tab=files&file=${encodeURIComponent(String(id))}`;
			const html = await (await other.get(path)).text();
			const response = await other.get(fileHref(String(id), '201908-mottakere.pdf'));

			assertHas(
				html,
				'The files that this version of the page linked to, as they were then.',
				"Files can't be opened in this copy of the viewer.",
				'PDF · 45 bytes'
			);
			assertHasNot(html, 'data-file=', '>Preview</a>', '>Download</a>', 'SHA-256', '<iframe class="file-preview"');
			assert.equal(textsOf(html, 'file-name').length, 6);
			assert.equal(response.status, 503);
			assert.equal(await response.text(), "Files can't be opened in this copy of the viewer.");
		} finally {
			other.close();
		}
	});
});

describe('the URLs of an entry', () => {
	test('answers 200 for the time of an entry', async () => {
		assert.equal((await get(`/page/${KEYS.aap}/2026-11-03T15:07:37Z`)).status, 200);
	});

	test('redirects a time with decimals to the time of the entry, with the tab', async () => {
		const response = await get(`/page/${KEYS.aap}/2026-11-03T15:07:37.045Z?tab=files`);

		assert.equal(response.status, 307);
		assert.equal(response.headers.get('location'), `/page/${KEYS.aap}/2026-11-03T15:07:37Z?tab=files`);
	});

	test('redirects a time between two entries to the entry that was in force then', async () => {
		const response = await get(`/page/${KEYS.aap}/2026-10-01T12:00:00Z`);

		assert.equal(response.status, 307);
		assert.equal(response.headers.get('location'), `/page/${KEYS.aap}/2026-08-15T05:00:00Z`);
	});

	test('answers the data of a click on such a time with the redirect, which SvelteKit follows', async () => {
		const response = await get(`/page/${KEYS.aap}/2026-10-01T12:00:00Z/__data.json`);

		assert.equal(response.status, 200);
		assert.deepEqual(await response.json(), {
			type: 'redirect',
			status: 307,
			location: `/page/${KEYS.aap}/2026-08-15T05:00:00Z`,
		});
	});

	test('answers 404 for a time before the first entry, with the history around the message and no reference', async () => {
		const response = await get(`/page/${KEYS.aap}/2021-01-01T00:00:00Z`);
		const html = await response.text();

		assert.equal(response.status, 404);
		assertHas(html, 'The archive has nothing of this page from 1 January 2021 at 01:00 or earlier.', 'History');
		assertHasNot(html, 'Copy reference', 'aria-current="true"');
	});

	test('answers 404 for a number and for what is not a time', async () => {
		const message =
			'The link does not end with a time. A link to a version ends with a time such as 2026-11-03T15:07:37Z.';
		const times = ['14', '2026-02-30T00:00:00Z', '2026-11-03T15:07:37', '2026-11-03T15:07:37+01:00'];
		const responses = await Promise.all(
			times.map((time) => get(`/page/${KEYS.aap}/${encodeURIComponent(time).replaceAll('%3A', ':')}`))
		);
		for (const [index, response] of responses.entries()) {
			assert.equal(response.status, 404, times[index]);
		}
		for (const text of await Promise.all(responses.map((response) => response.text()))) assertHas(text, message);
	});
});

// The number of times a text is in the HTML
const countOf = (html: string, text: string) => html.split(text).length - 1;

const RESET = 'data-sveltekit-reset="false"';

describe('the landmarks of every screen', () => {
	test('has exactly one <main> on a version, a removal, a redirect, a 404 in the page view and a page that is not in the archive', async () => {
		const paths = [
			`/page/${KEYS.aap}`,
			`/page/${KEYS.table}/2026-12-04T09:15:00Z`,
			`/page/${KEYS.moved}`,
			`/page/${KEYS.aap}/2021-01-01T00:00:00Z`,
			'/page/finnes-ikke:no',
		];
		const responses = await Promise.all(paths.map((path) => get(path)));

		assert.deepEqual(
			responses.map((response) => response.status),
			[200, 200, 200, 404, 404]
		);
		for (const [index, html] of (await Promise.all(responses.map((response) => response.text()))).entries()) {
			assert.equal(countOf(html, '<main'), 1, paths[index]);
		}
	});

	test('has the title of the error in the tab of a page that is not in the archive', async () => {
		const response = await get('/page/finnes-ikke:no');

		assert.equal(response.status, 404);
		assertHas(await response.text(), '<title>Not in the archive · CMS archive</title>');
	});

	test('has the title, the history and the panels inside the <main> of the page view', async () => {
		const html = await htmlOf(`/page/${KEYS.aap}`);
		const main = html.slice(html.indexOf('<main class="page-view">'), html.indexOf('</main>'));

		assertHas(main, '<h1>Arbeidsavklaringspenger (AAP)</h1>', 'aria-label="History"', 'aria-label="The archived page"');
		assertHas(main, 'aria-label="This version"');
	});

	test('has the message of a 404 in the page view inside the <main>, with no <main> of its own', async () => {
		const response = await get(`/page/${KEYS.aap}/2021-01-01T00:00:00Z`);
		const html = await response.text();
		const main = html.slice(html.indexOf('<main class="page-view">'), html.indexOf('</main>'));

		assertHas(main, 'The archive has nothing of this page from 1 January 2021 at 01:00 or earlier.');
	});
});

describe('the links that keep the focus and the scroll position', () => {
	test('are the entries of the history, Today, the form with the date, Older, Newer, the tabs and Export as PDF', async () => {
		const html = await htmlOf(`/page/${KEYS.aap}/2026-08-15T05:00:00Z`);

		assert.equal(entryLinksOf(html).length, 39);
		assertHas(
			html,
			`<form method="get" action="/page/${KEYS.aap}" ${RESET}>`,
			`<a class="button" href="/page/${KEYS.aap}" ${RESET}>Today</a>`,
			`<a class="button button-older" href="/page/${KEYS.aap}/2026-07-01T05:00:00Z" ${RESET}>`,
			`<a class="button button-newer" href="/page/${KEYS.aap}/2026-11-03T15:07:37Z" ${RESET}>`,
			`<a href="/page/${KEYS.aap}/2026-08-15T05:00:00Z" ${RESET} aria-current="page">Source</a>`,
			`<a href="/page/${KEYS.aap}/2026-08-15T05:00:00Z?tab=files" ${RESET}>`,
			`<a href="/page/${KEYS.aap}/2026-08-15T05:00:00Z?tab=linked" ${RESET}>`
		);
		// The 39 entries, Today, the form, Older, Newer, the three tabs and Export as PDF, and nothing else
		assert.equal(countOf(html, RESET), 47);
	});

	test('are not the links in the place of a removal or a redirect, which open another entry or page', async () => {
		const removal = await htmlOf(`/page/${KEYS.table}/2026-12-04T09:15:00Z`);
		const redirect = await htmlOf(`/page/${KEYS.moved}`);

		assertHas(
			removal,
			`<a class="two-line-link" href="/page/${KEYS.table}/2021-06-03T14:01:31Z">`,
			`<a class="two-line-link" href="/page/${KEYS.table}/2026-12-05T07:30:00Z">`
		);
		assertHas(
			redirect,
			`<a class="dark-link" href="/page/${KEYS.live}?on=2025-02-03">`,
			`<a class="button" href="/page/${KEYS.moved}/2023-02-02T09:41:00Z">The last version before the redirect</a>`
		);
	});
});

describe('a page that redirects to its own URL, and has a removal first', () => {
	test('says that the redirect has no other URL, and links to the last version before it', async () => {
		const html = await htmlOf(`/page/${KEYS.cycle}`);

		assert.deepEqual(textsOf(html, 'not-on-site'), [
			'Redirects, but not to another URL The site answered with a redirect that had no other URL than this one, so there is no other page to open. The last version before the redirect',
		]);
		assertHas(
			html,
			`<a class="button" href="/page/${KEYS.cycle}/2024-04-01T09:00:00Z">The last version before the redirect</a>`
		);
		assertHasNot(html, 'dark-link', 'The archive has no page that had that URL', 'The URL redirects to');
	});

	test('writes no URL and no other page for the redirect in its row of the history, its heading, its source and its reference', async () => {
		const html = await htmlOf(`/page/${KEYS.cycle}`);

		assert.deepEqual(textsOf(html, 'entry-change'), [
			'Redirects, but not to another URL · still so',
			'Published again, with changes',
			'Redirects to www.nav.no/finnes-ikke',
			'Published again, with changes',
			'Removed from nav.no',
		]);
		assertHas(
			html,
			[
				'Runde',
				'https://www.nav.no/runde',
				'',
				'Has redirected, but not to another URL, since 1 May 2024 at 11:00 (Norwegian time).',
			].join('\n')
		);
		assertHas(
			html,
			'On 1 May 2024 this URL answered with a redirect, but not to another URL',
			'The nightly check found a change, and the URL answered with a redirect that had no other URL.'
		);
		assertHasNot(
			html,
			'Redirects to www.nav.no/runde',
			'redirected to https://www.nav.no/runde',
			'sent visitors to another page',
			'redirected to another page'
		);
	});

	test('has the type of its newest version in the title line, which has none, and leaves the part out', async () => {
		const html = await htmlOf(`/page/${KEYS.cycle}`);

		assert.deepEqual(textsOf(html, 'page-title-meta'), [
			'https://www.nav.no/runde · Bokmål · 5 entries since January 2024',
		]);
	});

	test('links a removal that has only a version after it to that version', async () => {
		const html = await htmlOf(`/page/${KEYS.cycle}/2024-01-15T09:00:00Z`);

		assert.deepEqual(textsOf(html, 'two-line-link'), ['The first version after In force 1 Feb 2024 – 1 Mar 2024']);
	});

	test('links a redirect to a URL that no page in the archive has had to the version before it', async () => {
		const html = await htmlOf(`/page/${KEYS.cycle}/2024-03-01T09:00:00Z`);

		assertHas(
			html,
			'The URL redirected to <span class="mono">www.nav.no/finnes-ikke</span>',
			'The archive has no page that had that URL on 1 March 2024.',
			`<a class="button" href="/page/${KEYS.cycle}/2024-02-01T09:00:00Z">The last version before the redirect</a>`
		);
		assertHasNot(html, 'dark-link');
	});
});

describe('a version of a page that moved and had another title', () => {
	test('has the title of the version in the tab and in the reference, and the page its title now', async () => {
		const html = await htmlOf(`/page/${KEYS.renamed}/2023-01-10T09:00:00Z`);

		assertHas(
			html,
			'<title>Gammel side, 10 Jan 2023, 10:00 · CMS archive</title>',
			'<h1>Flyttet side</h1>',
			['Gammel side', 'https://www.nav.no/gammel-side', '', 'In force from 10 January 2023 at 10:00'].join('\n')
		);
	});

	test('lists the page that linked to the URL it had then, with breaks', async () => {
		const html = await htmlOf(`/page/${KEYS.renamed}/2023-01-10T09:00:00Z?tab=linked`);

		assert.deepEqual(textsOf(html, 'linked-row'), [
			'Lenkeside www.nav.no/lenkeside?visning=alle Has linked here, with breaks, since 1 Nov 2022',
		]);
	});
});

describe('the tab that is open, in the links and the form', () => {
	test('links the tabs of a URL without a time to URLs without a time', async () => {
		const html = await htmlOf(`/page/${KEYS.aap}`);

		assertHas(
			html,
			`<a href="/page/${KEYS.aap}" ${RESET} aria-current="page">Source</a>`,
			`<a href="/page/${KEYS.aap}?tab=files" ${RESET}>`,
			`<a href="/page/${KEYS.aap}?tab=linked" ${RESET}>`
		);
	});

	test('keeps the open tab in the form with the date and in each row of the history', async () => {
		const html = await htmlOf(`/page/${KEYS.aap}?tab=files`);

		assertHas(html, '<input type="hidden" name="tab" value="files"/>');
		for (const { href } of entryLinksOf(html)) assert.match(href, /\?tab=files$/);
	});
});

describe('the history in the HTML from the server', () => {
	test('counts the changes to the page itself and to shared content', async () => {
		assertHas(await htmlOf(`/page/${KEYS.aap}`), 'Changes to the page itself (17)', 'Changes to shared content (22)');
	});

	test('has the year of the entry that is shown open, and the other years closed', async () => {
		const html = await htmlOf(`/page/${KEYS.aap}/2023-05-21T06:00:00Z`);
		const years = [
			...html.matchAll(/<details class="year"( open="")?>[\s\S]*?<span class="year-name">[\s\S]*?(\d{4})</g),
		];

		assert.deepEqual(
			years.filter((match) => match[1] !== undefined).map((match) => match[2]),
			['2023']
		);
		assert.equal(years.length, 6);
	});
});

// The tags of a page: the class of each, the first shape of its icon, and its text. The comments that Svelte writes
// for its blocks are left out.
const tagsOf = (html: string) =>
	[
		...html
			.replaceAll(/<!--[\s\S]*?-->/g, '')
			.matchAll(
				/<span class="(tag[^"]*)"><svg[^>]*>(<(?:path|circle)[^>]*><\/(?:path|circle)>)[\s\S]*?<\/svg>([^<]*)<\/span>/g
			),
	].map((match) => ({ className: match[1], icon: match[2], text: match[3] }));

describe('the title of a page', () => {
	test('has the tag of a page on the site, and of a removed page', async () => {
		assertHas(await htmlOf(`/page/${KEYS.aap}`), '<span class="tag tag-on-site">');
		assert.deepEqual(tagsOf(await htmlOf(`/page/${KEYS.removed}`)), [
			{ className: 'tag', icon: '<circle cx="12" cy="12" r="9"></circle>', text: 'Removed 1 Sep 2022' },
		]);
	});

	test('has the tag of each status with its icon', async () => {
		assert.deepEqual(tagsOf(await htmlOf(`/page/${KEYS.aap}`)), [
			{ className: 'tag tag-on-site', icon: '<path d="M5 12.5l4.5 4.5L19 7.5"></path>', text: 'On the site now' },
		]);
		assert.deepEqual(tagsOf(await htmlOf(`/page/${KEYS.moved}`)), [
			{ className: 'tag tag-redirect', icon: '<path d="M5 12h14"></path>', text: 'Redirects since 3 Feb 2025' },
		]);
	});
});

describe('the Files tab and the Linked from tab, in more cases', () => {
	test('writes a file whose link has only the kind of the file by its name', async () => {
		const names = textsOf(await htmlOf(`/page/${KEYS.article}?tab=files`), 'file-name');

		assert.equal(names[3], '1965-2018.xls');
		assert.equal(names[0], '201908-mottakere.pdf (pdf)');
	});

	test('says how many of the pages that linked are shown when it is not all', async () => {
		const url = 'https://www.nav.no/mange';
		const snapshot = (key: string, links: string[] = []) =>
			pageSnapshot({
				key,
				number: 1,
				capturedAt: '2026-01-01T08:00:00.000Z',
				cause: 'sweep',
				url: key === 'mange:no' ? url : `https://www.nav.no/${key.slice(0, -3)}`,
				title: `${key} - nav.no`,
				body: '<p>Lenke.</p>',
				links,
			});
		const many = documentsOf([
			{ snapshots: [snapshot('mange:no')] },
			...Array.from({ length: 101 }, (_, index) => ({
				snapshots: [snapshot(`lenker-${String(index).padStart(3, '0')}:no`, [url])],
			})),
		]);
		const saved = structuredClone(documents);
		for (const [index, byId] of Object.entries(many)) Object.assign((documents[index] ??= {}), byId);
		try {
			const html = await htmlOf('/page/mange:no?tab=linked');

			assertHas(html, 'Linked from (101)', 'The first 100 of 101 pages are shown.');
			assert.equal(textsOf(html, 'linked-row').length, 100);
		} finally {
			for (const index of Object.keys(documents)) delete documents[index];
			Object.assign(documents, saved);
		}
	});
});

describe('a page that was opened from a search', () => {
	const SEARCH = 'search=q%3Darbeidsevne%26page%3D2';
	// The same, as the HTML writes it in an attribute
	const KEPT = SEARCH.replaceAll('&', '&amp;');
	const BREADCRUMB = '<nav class="breadcrumb" aria-label="Breadcrumb">';

	test('has the breadcrumb back to the search, with its words and its page of hits', async () => {
		const html = await htmlOf(`/page/${KEYS.aap}?${SEARCH}`);

		assertHas(html, `${BREADCRUMB}<a href="/search?q=arbeidsevne&amp;page=2">Search: “arbeidsevne”</a>`);
	});

	test('has "Search" as the breadcrumb, to the search with its filters, for a search without words', async () => {
		assertHas(await htmlOf(`/page/${KEYS.aap}?search=`), `${BREADCRUMB}<a href="/search">Search</a>`);
		assertHas(
			await htmlOf(`/page/${KEYS.aap}?search=sort%3Dnewest`),
			`${BREADCRUMB}<a href="/search?sort=newest">Search</a>`
		);
	});

	test('has "Search" as the breadcrumb, to the start page, when it was not opened from a search', async () => {
		assertHas(await htmlOf(`/page/${KEYS.aap}`), `${BREADCRUMB}<a href="/">Search</a>`);
	});

	test('keeps the search in the entries, Today, Older, Newer, the tabs, the form with the date and Export as PDF', async () => {
		const html = await htmlOf(`/page/${KEYS.aap}/2026-08-15T05:00:00Z?${SEARCH}`);

		assert.equal(entryLinksOf(html).length, 39);
		for (const { href } of entryLinksOf(html)) assert.ok(href.endsWith(`?${KEPT}`), href);
		assertHas(
			html,
			`<a class="button" href="/page/${KEYS.aap}?${KEPT}" ${RESET}>Today</a>`,
			`<a class="button button-older" href="/page/${KEYS.aap}/2026-07-01T05:00:00Z?${KEPT}" ${RESET}>`,
			`<a class="button button-newer" href="/page/${KEYS.aap}/2026-11-03T15:07:37Z?${KEPT}" ${RESET}>`,
			`<a href="/page/${KEYS.aap}/2026-08-15T05:00:00Z?${KEPT}" ${RESET} aria-current="page">Source</a>`,
			`<a href="/page/${KEYS.aap}/2026-08-15T05:00:00Z?tab=files&amp;${KEPT}" ${RESET}>`,
			`<a href="/page/${KEYS.aap}/2026-08-15T05:00:00Z?tab=linked&amp;${KEPT}" ${RESET}>`,
			'<input type="hidden" name="search" value="q=arbeidsevne&amp;page=2"/>',
			`<a class="button export-button" id="export-pdf" href="/page/${KEYS.aap}/2026-08-15T05:00:00Z?${KEPT}&amp;export=pdf" ${RESET}>`
		);
		// The 39 entries, Today, the form, Older, Newer, the three tabs and Export as PDF, as without the search
		assert.equal(countOf(html, RESET), 47);
	});

	test('keeps the tab and then the search in the form with the date', async () => {
		const html = await htmlOf(`/page/${KEYS.aap}?tab=files&${SEARCH}`);

		assertHas(
			html,
			'<input type="hidden" name="tab" value="files"/><input type="hidden" name="search" value="q=arbeidsevne&amp;page=2"/>'
		);
	});

	test('keeps the search in the links to the versions around a removal, and to the last version before a redirect', async () => {
		const removal = await htmlOf(`/page/${KEYS.table}/2026-12-04T09:15:00Z?search=`);
		const redirect = await htmlOf(`/page/${KEYS.moved}?search=`);

		assertHas(
			removal,
			`<a class="two-line-link" href="/page/${KEYS.table}/2021-06-03T14:01:31Z?search=">`,
			`<a class="two-line-link" href="/page/${KEYS.table}/2026-12-05T07:30:00Z?search=">`
		);
		assertHas(redirect, `<a class="button" href="/page/${KEYS.moved}/2023-02-02T09:41:00Z?search=">`);
	});

	test('does not keep the search in a link to another page, or in the reference', async () => {
		const linked = await htmlOf(`/page/${KEYS.aap}?tab=linked&${SEARCH}`);
		const redirect = await htmlOf(`/page/${KEYS.moved}?${SEARCH}`);

		assertHas(
			linked,
			`href="/page/${KEYS.table}?on=2026-12-05"`,
			`href="/page/${KEYS.live}?on=2026-12-05"`,
			`Archived version:\n${origin}/page/${KEYS.aap}/2026-11-03T15:07:37Z\n`
		);
		assertHas(redirect, `<a class="dark-link" href="/page/${KEYS.live}?on=2025-02-03">`);
	});
});

describe('the field for a date in the history', () => {
	test('is a text field for dd.mm.yyyy, which is required', async () => {
		const html = await htmlOf(`/page/${KEYS.aap}`);

		assertHas(
			html,
			'<label for="on">Show the page as it was on</label>',
			'<input id="on" name="on" type="text" placeholder="dd.mm.yyyy" autocomplete="off" value="" required=""/>'
		);
		assertHasNot(html, 'type="date"', 'aria-invalid');
	});

	test('has the date of the URL as dd.mm.yyyy, and does not mark it as what is not a date', async () => {
		const html = await htmlOf(`/page/${KEYS.aap}?on=2026-11-27`);

		assertHas(html, 'value="27.11.2026" required=""/>');
		assertHasNot(html, 'aria-invalid', 'aria-describedby');
	});

	test('does not read `on` when the path has a time, also when it is not a date', async () => {
		const html = await htmlOf(`/page/${KEYS.aap}/2026-11-03T15:07:37Z?on=31.02.2026`);

		assertHas(
			html,
			'<input id="on" name="on" type="text" placeholder="dd.mm.yyyy" autocomplete="off" value="" required=""/>'
		);
		assertHasNot(html, 'aria-invalid', 'aria-describedby');
		// Export as PDF keeps every parameter of the URL in its link, and the field has nothing of `on`
		assert.equal(countOf(html, '31.02.2026'), 1);
		assertHas(html, `href="/page/${KEYS.aap}/2026-11-03T15:07:37Z?on=31.02.2026&amp;export=pdf"`);
	});

	test('redirects a date written as dd.mm.yyyy to the date as yyyy-mm-dd, with the tab and the search', async () => {
		const response = await get(`/page/${KEYS.aap}?on=27.11.2026&tab=files&search=q%3Daap`);

		assert.equal(response.status, 307);
		assert.equal(response.headers.get('location'), `/page/${KEYS.aap}?on=2026-11-27&tab=files&search=q%3Daap`);
	});

	test('answers 404 for what is not a date, with the message, and has what was typed in the field', async () => {
		const response = await get(`/page/${KEYS.aap}?on=31.02.2026`);
		const html = await response.text();

		assert.equal(response.status, 404);
		assertHas(
			html,
			'“31.02.2026” is not a date. Write a date as dd.mm.yyyy, such as 27.11.2026.',
			'value="31.02.2026" required="" aria-invalid="true" aria-describedby="entry-problem"/>'
		);
	});

	test('is described by the message, which has both sentences, for what is not a date', async () => {
		const html = await (await get(`/page/${KEYS.aap}?on=31.02.2026&tab=files`)).text();

		assertHas(
			html,
			'<p id="entry-problem">“31.02.2026” is not a date. Write a date as dd.mm.yyyy, such as 27.11.2026.</p>'
		);
		// The id is on one element, and the field is the only one that names it
		assert.equal(html.split('id="entry-problem"').length, 2);
		assert.equal(html.split('aria-describedby=').length, 2);
	});
});

describe('the title of the tab of an entry that could not be shown', () => {
	test('is "Not in the archive" for an entry that the page does not have', async () => {
		const response = await get(`/page/${KEYS.aap}/2021-01-01T00:00:00Z`);

		assert.equal(response.status, 404);
		assertHas(await response.text(), '<title>Not in the archive · CMS archive</title>');
	});

	test('is "The version could not be read" when OpenSearch fails for the snapshot of the version', async () => {
		// The page and the snapshot of the version are each read by id, and only the snapshot fails
		failing = 'ingestion-snapshots-v1/_doc/';
		try {
			const response = await get(`/page/${KEYS.aap}/2026-08-15T05:00:00Z`);
			const html = await response.text();

			assert.equal(response.status, 500);
			assertHas(html, '<title>The version could not be read · CMS archive</title>', 'aria-label="History"');
		} finally {
			failing = undefined;
		}
	});
});

describe('the top bar of a page', () => {
	test('has the search field, as a form with GET to the search, with its label, its placeholder and a hidden button', async () => {
		const html = await htmlOf(`/page/${KEYS.aap}`);
		const bar = html.slice(html.indexOf('<header class="top-bar">'), html.indexOf('</header>'));

		assertHas(
			bar,
			'<a class="brand" href="/">',
			'<form class="top-search" method="get" action="/search" role="search">',
			'<label class="visually-hidden" for="top-search">Search the text, or paste a nav.no URL</label>',
			'<input id="top-search" name="q" type="search" placeholder="Search the text, or paste a nav.no URL" autocomplete="off"/>',
			'<button class="visually-hidden" type="submit">Search</button>'
		);
		// Nothing after "CMS archive", and no link at the right
		assertHasNot(bar, 'top-bar-crumb', 'top-bar-link');
	});

	test('has the search field on a page that is not in the archive', async () => {
		const response = await get('/page/finnes-ikke:no');

		assert.equal(response.status, 404);
		assertHas(await response.text(), '<input id="top-search" name="q"');
	});
});

// The link in the title row, as the HTML writes it, with the query string of the URL that it opens
const exportLink = (href: string) =>
	`<a class="button export-button" id="export-pdf" href="${href.replaceAll('&', '&amp;')}" ${RESET}>`;
// The HTML of the dialog, from `<dialog` to `</dialog>`, or undefined when the screen has none
const dialogOf = (html: string) => /<dialog[\s\S]*<\/dialog>/.exec(html)?.[0];

// The built app reads PDF_GENERATOR_URL when it is imported, so it is started without it in a process of its own,
// which prints the port that it listens on
// Starts the built app in a process of its own, without one environment variable
const startWithout = async (variable: string) => {
	const env = { ...process.env };
	delete env[variable];
	const code = [
		`import { createServer } from 'node:http';`,
		`const { handler } = await import(${JSON.stringify(HANDLER)});`,
		`const server = createServer((request, response) => handler(request, response, () => { response.statusCode = 404; response.end(); }));`,
		`server.listen(0, '127.0.0.1', () => process.stdout.write(String(server.address().port) + '\\n'));`,
	].join('\n');
	const child = spawn(process.execPath, ['--input-type=module', '--eval', code], {
		env,
		stdio: ['ignore', 'pipe', 'inherit'],
	});
	const port = await new Promise<string>((resolve, reject) => {
		child.stdout.once('data', (data: Buffer) => resolve(data.toString().trim()));
		child.once('exit', (status) => reject(new Error(`The app exited with ${String(status)}`)));
	});
	return {
		get: (path: string) => fetch(`http://127.0.0.1:${port}${path}`, { redirect: 'manual' }),
		close: () => child.kill(),
	};
};

const startWithoutPdfApp = () => startWithout('PDF_GENERATOR_URL');

describe('Export as PDF', () => {
	const OFF = '<span class="button button-off export-button" aria-disabled="true">';
	const SEARCH = 'search=q%3Darbeidsevne%26page%3D2';
	const DIALOG = '<dialog class="export-dialog" open="" aria-labelledby="export-heading">';

	test('links a version to the same URL with the dialog open, between Copy reference and Open on nav.no today', async () => {
		const html = await htmlOf(`/page/${KEYS.aap}`);
		const link = exportLink(`/page/${KEYS.aap}?export=pdf`);

		assertHas(html, link);
		assert.ok(html.indexOf('Copy reference') < html.indexOf(link), 'Copy reference comes first');
		assert.ok(html.indexOf(link) < html.indexOf('Open on nav.no today'), 'Open on nav.no today comes last');
		assert.deepEqual(textsOf(html, 'button export-button'), ['Export as PDF']);
	});

	test('keeps the time, the tab, the date and the search in its link', async () => {
		const version = await htmlOf(`/page/${KEYS.aap}/2026-08-15T05:00:00Z?tab=files&${SEARCH}`);
		const onDate = await htmlOf(`/page/${KEYS.aap}?on=2026-09-01&tab=linked`);

		assertHas(version, exportLink(`/page/${KEYS.aap}/2026-08-15T05:00:00Z?tab=files&${SEARCH}&export=pdf`));
		assertHas(onDate, exportLink(`/page/${KEYS.aap}?on=2026-09-01&tab=linked&export=pdf`));
	});

	test('is off on a removal and on a redirect, with the reason for a screen reader', async () => {
		for (const path of [`/page/${KEYS.table}/2026-12-04T09:15:00Z`, `/page/${KEYS.moved}`]) {
			// oxlint-disable-next-line no-await-in-loop -- two screens, one after the other
			const html = await htmlOf(path);

			assertHas(
				html,
				OFF,
				'Export as PDF<span class="visually-hidden"> A removal or a redirect has no page to export.</span>'
			);
			assertHasNot(html, 'id="export-pdf"');
		}
	});

	test('is not drawn when the page has no entry to show', async () => {
		const response = await get(`/page/${KEYS.aap}/2021-01-01T00:00:00Z`);

		assert.equal(response.status, 404);
		assertHasNot(await response.text(), 'Export as PDF');
	});

	test('opens the dialog over the version with every text of screen 7', async () => {
		const html = await htmlOf(`/page/${KEYS.aap}/2026-11-03T15:07:37Z?export=pdf`);
		const dialog = dialogOf(html) ?? '';

		assertHas(
			dialog,
			DIALOG,
			'<h2 id="export-heading">Export as PDF</h2>',
			'aria-label="Close"',
			'<span class="export-name">Arbeidsavklaringspenger (AAP)</span> <span class="mono">www.nav.no/aap</span>',
			'<span class="export-version-heading">This version</span>',
			'<span class="export-version-note">In force from 3 November 2026 at 16:07, and still on the site</span>',
			'<h3>The PDF has</h3>',
			'<span>Make it PDF/A, the format for long-term storage</span>',
			'The file will be named <span class="mono">aap_2026-11-03_1607.pdf</span>',
			'<div class="export-status" role="status">'
		);
		assertHas(
			dialog,
			'<li>all the text, with every section that can be opened shown open</li>',
			'<li>a first line with the title, the URL, the period it was in force and the checksum</li>',
			'<li>a marked place where the page had an image or a video</li>'
		);
		assert.deepEqual(textsOf(dialog, 'export-foot'), ['Cancel Export PDF']);
		// The dialog is over the page, and not in its one `<main>`
		assert.ok(html.indexOf('</main>') < html.indexOf('<dialog'), 'the dialog comes after the <main>');
		assert.equal(countOf(html, '<main'), 1);
	});

	test('writes the period of an older version with its end', async () => {
		const dialog = dialogOf(await htmlOf(`/page/${KEYS.aap}/2026-08-15T05:00:00Z?export=pdf`)) ?? '';

		assertHas(
			dialog,
			'In force from 15 August 2026 at 07:00 to 3 November 2026 at 16:07',
			'<span class="mono">aap_2026-08-15_0700.pdf</span>'
		);
	});

	test('names the version by the title it had, and not by the title the page has now', async () => {
		const dialog = dialogOf(await htmlOf(`/page/${KEYS.renamed}/2023-01-10T09:00:00Z?export=pdf`)) ?? '';

		assertHas(dialog, DIALOG, '<span class="export-name">Gammel side</span>');
		assertHasNot(dialog, 'Flyttet side');
	});

	test('sends the form to the PDF of the version, with the check box of PDF/A not ticked', async () => {
		const dialog = dialogOf(await htmlOf(`/page/${KEYS.aap}/2026-11-03T15:07:37Z?export=pdf`)) ?? '';

		assertHas(
			dialog,
			`<form method="get" action="/export/${KEYS.aap}/39" data-sveltekit-reload="">`,
			'<input type="checkbox" name="pdfa"/>',
			'<button class="dark-button export-submit" type="submit">'
		);
	});

	// Found in the browser on 2026-12-08: the form has `data-sveltekit-reload`, which SvelteKit reads from every element
	// above a link, and Cancel loaded the whole page again, with the focus on the body
	const IN_PAGE = 'data-sveltekit-reload="false"';

	test('links Close and Cancel to the same URL without the dialog, with the tab and the search, in the page', async () => {
		const dialog =
			dialogOf(await htmlOf(`/page/${KEYS.aap}/2026-08-15T05:00:00Z?tab=files&export=pdf&${SEARCH}`)) ?? '';
		const closed = `/page/${KEYS.aap}/2026-08-15T05:00:00Z?tab=files&amp;${SEARCH.replaceAll('&', '&amp;')}`;

		assertHas(
			dialog,
			`<a class="export-close" href="${closed}" ${RESET} ${IN_PAGE} aria-label="Close">`,
			`<a class="button" href="${closed}" ${RESET} ${IN_PAGE}>Cancel</a>`
		);
		assertHasNot(dialog, 'export=');
	});

	test('has no dialog without export=pdf, for another value, and on a removal or a redirect', async () => {
		for (const path of [
			`/page/${KEYS.aap}`,
			`/page/${KEYS.aap}?export=zip`,
			`/page/${KEYS.table}/2026-12-04T09:15:00Z?export=pdf`,
			`/page/${KEYS.moved}?export=pdf`,
		]) {
			// oxlint-disable-next-line no-await-in-loop -- four screens, one after the other
			assertHasNot(await htmlOf(path), '<dialog');
		}
	});

	test('answers the action of the form with the PDF as a file, and as PDF/A with the box ticked', async () => {
		const response = await get(`/export/${KEYS.aap}/39`);
		const pdfa = await get(`/export/${KEYS.aap}/39?pdfa=on`);

		assert.equal(response.status, 200);
		assert.equal(response.headers.get('content-disposition'), 'attachment; filename="aap_2026-11-03_1607.pdf"');
		assert.equal(await response.text(), FAKE_PDF);
		assert.equal(pdfa.status, 200);
		await pdfa.arrayBuffer();
		assert.equal(pdfApp.requests.at(-2)?.fields.stages, undefined);
		assert.ok(pdfApp.requests.at(-1)?.fields.stages?.includes('PDF/A-2b'));
	});
});

describe('Export as PDF without the PDF app', () => {
	test('draws the button off on a version, with the reason, opens no dialog, and answers the export with 503', async () => {
		const other = await startWithoutPdfApp();
		try {
			const html = await (await other.get(`/page/${KEYS.aap}?export=pdf`)).text();
			const response = await other.get(`/export/${KEYS.aap}/39`);

			assertHas(
				html,
				'<span class="button button-off export-button" aria-disabled="true">',
				'Export as PDF<span class="visually-hidden"> PDF export is not set up in this copy of the viewer.</span>'
			);
			assertHasNot(html, 'id="export-pdf"', '<dialog');
			assert.equal(response.status, 503);
			assert.equal(await response.text(), 'PDF export is not set up in this copy of the viewer.');
		} finally {
			other.close();
		}
	});
});
