// node:test's test() returns a promise the runner tracks itself
/* oxlint-disable typescript/no-floating-promises */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { check } from '@itsy/html/check';
import { createArchive } from '@navikt/navno-archive-client';
import { DOCUMENT_HEADERS, documentOf, EXPORT_CSS, linkedFilesOf, pdfDocumentOf } from '#lib/server/document.ts';
import { renderDocument } from '#lib/server/renderDocument.ts';
import { fakeOpenSearch } from './fakeOpenSearch.ts';
import { documentsOf, KEYS, pageSnapshot, SAMPLE_CSS, sampleDocuments } from './sampleArchive.ts';

const archive = createArchive({
	url: 'http://opensearch.test',
	username: 'user',
	password: 'password',
	fetch: fakeOpenSearch(sampleDocuments()).fetch,
});

describe('renderDocument', () => {
	const accordions =
		'<main><details open=""><summary><h2>Hvem kan få?</h2></summary><p>Alle.</p></details>' +
		'<details id="a" open=""><summary>B</summary></details></main>';

	test('wraps the archived page in a document with the stylesheet in it', () => {
		assert.equal(
			renderDocument(
				{ html: '<main><h1>AAP</h1></main>', title: 'AAP - nav.no', lang: 'no' },
				{ css: 'h1 { margin: 0 }' }
			),
			'<!doctype html><html lang="no"><head><meta charset="utf-8">' +
				'<meta name="viewport" content="width=device-width, initial-scale=1"><title>AAP - nav.no</title>' +
				'<style>h1 { margin: 0 }</style></head><body><main><h1>AAP</h1></main></body></html>'
		);
	});

	test('closes every accordion, also one that has other attributes', () => {
		assert.match(
			renderDocument({ html: accordions, title: 'AAP' }, { css: '' }),
			/<main><details><summary><h2>Hvem kan få\?<\/h2><\/summary><p>Alle\.<\/p><\/details><details id="a"><summary>B<\/summary><\/details><\/main>/
		);
	});

	test('leaves every accordion open when it is asked to', () => {
		assert.ok(renderDocument({ html: accordions, title: 'AAP' }, { css: '', details: 'open' }).includes(accordions));
	});

	test('opens an accordion that is stored closed, when it is asked to', () => {
		assert.match(
			renderDocument(
				{ html: '<main><details id="a"><summary>B</summary></details></main>', title: 'T' },
				{ css: '', details: 'open' }
			),
			/<details id="a" open=""><summary>B<\/summary><\/details>/
		);
	});

	test('writes the title as text, and the language of the page', () => {
		const document = renderDocument({ html: '<main></main>', title: 'A <b> & "c"', lang: 'nn' }, { css: '' });

		assert.match(document, /<title>A &lt;b&gt; &amp; &quot;c&quot;<\/title>/);
		assert.match(document, /^<!doctype html><html lang="nn">/);
	});

	test('takes a page without a language to be in Norwegian', () => {
		assert.match(
			renderDocument({ html: '<main></main>', title: 'T' }, { css: '' }),
			/^<!doctype html><html lang="no">/
		);
	});
});

describe('documentOf', () => {
	test('makes the document of a version with the stylesheet of the archive, and with its accordions closed', async () => {
		const document = await documentOf(archive, KEYS.aap, 39);

		assert.match(document ?? '', /^<!doctype html><html lang="no">/);
		assert.ok(document?.includes(`<style>${SAMPLE_CSS}</style>`));
		assert.match(document ?? '', /<title>Arbeidsavklaringspenger \(AAP\) - nav\.no<\/title>/);
		assert.match(document ?? '', /<details><summary><h2>Hvor lang tid tar det\?<\/h2><\/summary>/);
		assert.doesNotMatch(document ?? '', /<details open/);
	});

	test('makes the document in the language of the page', async () => {
		assert.match((await documentOf(archive, KEYS.moved, 1)) ?? '', /^<!doctype html><html lang="nn">/);
	});

	test('makes no document for a version that is not a page, or that the page does not have', async () => {
		assert.equal(await documentOf(archive, KEYS.table, 3), undefined);
		assert.equal(await documentOf(archive, KEYS.table, 9), undefined);
	});

	test('has headers that let the document run no script and load nothing but the font', () => {
		assert.equal(DOCUMENT_HEADERS['content-type'], 'text/html; charset=utf-8');
		assert.equal(
			DOCUMENT_HEADERS['content-security-policy'],
			"sandbox allow-same-origin; default-src 'none'; style-src 'unsafe-inline'; font-src https://cdn.nav.no"
		);
	});

	test('has a header that makes a browser ask for the document again, because the stylesheet can change', () => {
		assert.equal(DOCUMENT_HEADERS['cache-control'], 'no-cache');
	});
});

// The first line of the PDF, from the document of a version
const lineOf = (document: string | undefined) => /<p class="export-line">(.*?)<\/p>/.exec(document ?? '')?.[1];

describe('pdfDocumentOf', () => {
	test('puts a first line before <main>, with the title, the URL, the period and the checksum', async () => {
		const made = await pdfDocumentOf(archive, KEYS.aap, 39);
		const snapshot = await archive.snapshot(KEYS.aap, 39);

		assert.match(made?.document ?? '', /<body><p class="export-line">[^<]*<\/p><main>/);
		assert.equal(
			lineOf(made?.document),
			'Arbeidsavklaringspenger (AAP) · https://www.nav.no/aap · In force from 3 November 2026 at 16:07 (Norwegian time). ' +
				`Still on the site when it was last checked, 5 December 2026 at 02:11. · Checksum of the content: ${snapshot?.hash}`
		);
	});

	test('returns the version as an entry of the history', async () => {
		const made = await pdfDocumentOf(archive, KEYS.aap, 39);

		assert.equal(made?.entry.number, 39);
		assert.equal(made?.entry.url, 'https://www.nav.no/aap');
		assert.equal(made?.entry.capturedAt, '2026-11-03T15:07:37.045Z');
	});

	test('leaves every accordion open', async () => {
		const document = (await pdfDocumentOf(archive, KEYS.aap, 39))?.document ?? '';

		assert.match(document, /<details open=""><summary><h2>Hvor lang tid tar det\?<\/h2><\/summary>/);
		assert.doesNotMatch(document, /<details>/);
	});

	test('adds the stylesheet of the first line after the stylesheet of the archive', async () => {
		const document = (await pdfDocumentOf(archive, KEYS.aap, 39))?.document ?? '';

		assert.ok(document.includes(`<style>${SAMPLE_CSS}${EXPORT_CSS}</style>`));
		assert.match(EXPORT_CSS, /^\.export-line\{.*overflow-wrap:anywhere\}$/);
	});

	test('draws a line under the first line, between it and the page', () => {
		assert.match(EXPORT_CSS, /^\.export-line\{[^}]*border-bottom:1px solid #cbd5e1;/);
	});

	test('writes the time an older version was in force until, and nothing about the last check', async () => {
		const made = await pdfDocumentOf(archive, KEYS.aap, 38);

		assert.equal(made?.entry.until, '2026-11-03T15:07:37.045Z');
		assert.match(
			lineOf(made?.document) ?? '',
			/ · In force from 15 August 2026 at 07:00 to 3 November 2026 at 16:07 \(Norwegian time\)\. · Checksum/
		);
	});

	test('writes a title with markup in it as text, in the first line and in the title of the document', async () => {
		const snapshot = pageSnapshot({
			key: 'aaaa:no',
			number: 1,
			capturedAt: '2026-01-01T09:00:00.000Z',
			cause: 'replay',
			url: 'https://www.nav.no/tegn',
			title: 'A <b> & "c" - nav.no',
			body: '<h1>Tegn</h1>',
		});
		const reader = createArchive({
			url: 'http://opensearch.test',
			username: 'user',
			password: 'password',
			fetch: fakeOpenSearch(documentsOf([{ snapshots: [snapshot] }])).fetch,
		});

		const document = (await pdfDocumentOf(reader, 'aaaa:no', 1))?.document ?? '';

		assert.match(document, /<p class="export-line">A &lt;b&gt; &amp; &quot;c&quot; · https:\/\/www\.nav\.no\/tegn · /);
		assert.match(document, /<title>A &lt;b&gt; &amp; &quot;c&quot; - nav\.no<\/title>/);
	});

	test('gives a version without a title the title of the page', async () => {
		const snapshot = pageSnapshot({
			key: 'aaaa:no',
			number: 1,
			capturedAt: '2026-01-01T09:00:00.000Z',
			cause: 'replay',
			url: 'https://www.nav.no/uten',
			title: 'Uten tittel - nav.no',
			body: '<h1>Uten</h1>',
		});
		const documents = documentsOf([{ snapshots: [snapshot] }]);
		delete documents['ingestion-snapshots-v1']?.['aaaa:no:1']?.title;
		const reader = createArchive({
			url: 'http://opensearch.test',
			username: 'user',
			password: 'password',
			fetch: fakeOpenSearch(documents).fetch,
		});

		const document = (await pdfDocumentOf(reader, 'aaaa:no', 1))?.document ?? '';

		assert.match(document, /<title>Uten tittel - nav\.no<\/title>/);
		assert.match(document, /<p class="export-line">Uten tittel · https:\/\/www\.nav\.no\/uten · /);
	});

	test('makes the document in the language of the page', async () => {
		assert.match((await pdfDocumentOf(archive, KEYS.moved, 1))?.document ?? '', /^<!doctype html><html lang="nn">/);
	});

	test('makes no document for a removal, a redirect, or a version that the page does not have', async () => {
		assert.equal(await pdfDocumentOf(archive, KEYS.table, 3), undefined);
		assert.equal(await pdfDocumentOf(archive, KEYS.cycle, 3), undefined);
		assert.equal(await pdfDocumentOf(archive, KEYS.aap, 40), undefined);
		assert.equal(await pdfDocumentOf(archive, 'aaaa:no', 1), undefined);
	});

	test('makes a document that check() of @itsy/html finds nothing wrong with', async () => {
		// check() finds something only in the development build of the library, which `pnpm test` selects
		assert.ok(check.enabled);
		const document = (await pdfDocumentOf(archive, KEYS.aap, 39))?.document ?? '';

		assert.deepEqual(check(document), []);
	});
});

describe('linkedFilesOf', () => {
	test('lists the files of a snapshot, each with its record if the archive has the file', async () => {
		const snapshot = await archive.snapshot(KEYS.article, 1);
		assert.ok(snapshot);

		const files = await linkedFilesOf(archive, snapshot);

		assert.equal(files.length, 6);
		assert.deepEqual(
			files.map((file) => file.stored !== undefined),
			[true, true, true, true, true, false]
		);
		assert.equal(files[0]?.stored?.mediaType, 'application/pdf');
		assert.equal(files[0]?.stored?.id, files[0]?.id);
		assert.deepEqual(files[5], {
			url: `https://www.nav.no/_/attachment/download/${files[5]?.id}/mangler.pdf`,
			name: 'mangler.pdf',
			id: files[5]?.id,
			text: 'Mangler (pdf)',
		});
	});

	test('finds the record of a file that has no id by its URL', async () => {
		const snapshot = await archive.snapshot(KEYS.article, 1);
		assert.ok(snapshot);

		const files = await linkedFilesOf(archive, snapshot);

		assert.equal(files[4]?.id, undefined);
		assert.equal(files[4]?.stored?.id, files[4]?.url);
	});

	test('lists no files for a snapshot that links to none, or that is not a page', async () => {
		const snapshot = await archive.snapshot(KEYS.aap, 1);
		const removal = await archive.snapshot(KEYS.table, 3);
		assert.ok(snapshot && removal);

		assert.deepEqual(await linkedFilesOf(archive, snapshot), []);
		assert.deepEqual(await linkedFilesOf(archive, removal), []);
	});
});
