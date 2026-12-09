// node:test's test() returns a promise the runner tracks itself
/* oxlint-disable typescript/no-floating-promises */
// Tests of screens 2 and 3 from the built app, against the OpenSearch on this machine, over an archive whose URLs start
// with https://www.ekstern.dev.nav.no, as the URLs of the test archive in dev do. The app is started with that origin
// as `ARCHIVE_SITE_ORIGIN`. They store two pages in four indices with the prefix `viewer-test-app-origin-`, and delete
// them when they are done. `pnpm seed` has to have run first.
//
// Found in the viewer in dev on 2026-12-09: "Open a historical page" answered that the archive has no page that has had
// the URL, for every URL, and the filter "URL starts with" found no page.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { deleteArchive, storeArchive } from '../../opensearch/setUp.ts';
import { documentsOf, pageSnapshot } from '../../sampleArchive.ts';
import { startApp } from './startApp.ts';

const PREFIX = 'viewer-test-app-origin-';
const DEV = 'https://www.ekstern.dev.nav.no';

const AAP = 'd0000000-0000-4000-8000-000000000001:no';
const ARBEID = 'd0000000-0000-4000-8000-000000000002:no';

// A page with one snapshot on the origin in dev, with the word `opprinnelse`
const devPage = (key: string, path: string, title: string) =>
	pageSnapshot({
		key,
		number: 1,
		capturedAt: '2025-03-01T08:00:00.000Z',
		cause: 'replay',
		url: `${DEV}${path}`,
		title,
		body: `<h1>${title}</h1><p>Opprinnelse</p>`,
	});

let app: Awaited<ReturnType<typeof startApp>>;

before(async () => {
	await storeArchive(
		PREFIX,
		documentsOf([
			{ snapshots: [devPage(AAP, '/aap', 'Arbeidsavklaringspenger (AAP) - nav.no')] },
			{ snapshots: [devPage(ARBEID, '/no/person/arbeid', 'Arbeid - nav.no')] },
		])
	);
	app = await startApp(PREFIX, { siteOrigin: DEV });
});

after(async () => {
	app.close();
	await deleteArchive(PREFIX);
});

// The keys of the pages that the hits of a screen link to, in their order
const hitKeysOf = (html: string) =>
	[...html.matchAll(/<article class="hit">[\s\S]*?<h2><a href="\/page\/([^/"]+)\//g)].map(([, key]) =>
		decodeURIComponent(key ?? '')
	);

test('opens the page of a path, of a URL on nav.no, and of a URL on the origin of the archive', async () => {
	for (const url of ['/aap', 'www.nav.no/aap', `${DEV}/aap`]) {
		// One at a time, as a user sends the form
		// oxlint-disable-next-line no-await-in-loop
		const response = await app.get(`/open?${new URLSearchParams({ url }).toString()}`);

		assert.equal(response.status, 307, url);
		assert.equal(response.headers.get('location'), `/page/${AAP}`, url);
	}
});

test('finds the pages by the start of a URL on nav.no, read as the same path on the origin of the archive', async () => {
	const response = await app.get('/search?q=opprinnelse&prefix=www.nav.no%2Fno%2F');

	assert.equal(response.status, 200);
	assert.deepEqual(hitKeysOf(await response.text()), [ARBEID]);
	assert.deepEqual(
		(await app.archive.search({ text: 'opprinnelse', urlPrefix: 'www.nav.no/no/' })).hits.map((hit) => hit.key),
		[ARBEID]
	);
});

test('leaves the whole site on the origin of the archive out of the URL of a search', async () => {
	const response = await app.get('/search?q=opprinnelse&prefix=www.ekstern.dev.nav.no');

	assert.equal(response.status, 307);
	assert.equal(response.headers.get('location'), '/search?q=opprinnelse');
});

test('sends a search text that is a URL on the origin of the archive to "Open a historical page"', async () => {
	const response = await app.get(`/search?${new URLSearchParams({ q: `${DEV}/aap` }).toString()}`);

	assert.equal(response.status, 307);
	assert.equal(response.headers.get('location'), `/open?${new URLSearchParams({ url: `${DEV}/aap` }).toString()}`);
});
