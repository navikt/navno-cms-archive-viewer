// node:test's test() returns a promise the runner tracks itself
/* oxlint-disable typescript/no-floating-promises */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { createArchive } from '@navikt/navno-archive-client';
import { createPdfMaker, isPdfError } from '@navikt/navno-archive-client/pdf';
import { pdfDocumentOf } from '#lib/server/document.ts';
import { exportPdf } from '#lib/server/exportPdf.ts';
import { fakeOpenSearch } from './fakeOpenSearch.ts';
import { FAKE_PDF, type FakePdfAnswer, fakePdfApp } from './fakePdfApp.ts';
import { KEYS, sampleDocuments } from './sampleArchive.ts';

const archive = createArchive({
	url: 'http://opensearch.test',
	username: 'user',
	password: 'password',
	fetch: fakeOpenSearch(sampleDocuments()).fetch,
});

// Makes the reader and a PDF app that answers as a test says
const withPdfApp = (answer?: FakePdfAnswer) => {
	const app = fakePdfApp(answer === undefined ? {} : { answer });
	return { app, services: { archive, pdf: createPdfMaker({ url: 'http://pdf.test', fetch: app.fetch }) } };
};

describe('exportPdf', () => {
	test('returns the PDF of a version, named by its path and its time', async () => {
		const { services } = withPdfApp();

		const made = await exportPdf(services, KEYS.aap, 39, { pdfa: false });

		assert.equal(made?.name, 'aap_2026-11-03_1607.pdf');
		assert.equal(new TextDecoder().decode(made?.bytes), FAKE_PDF);
	});

	test('names an older version by its own time', async () => {
		const { services } = withPdfApp();

		assert.equal((await exportPdf(services, KEYS.aap, 38, { pdfa: false }))?.name, 'aap_2026-08-15_0700.pdf');
	});

	test('sends the PDF app the document of the version for a PDF', async () => {
		const { app, services } = withPdfApp();

		await exportPdf(services, KEYS.aap, 39, { pdfa: false });

		assert.equal(app.requests.length, 1);
		assert.equal(app.requests[0]?.document, (await pdfDocumentOf(archive, KEYS.aap, 39))?.document);
		assert.equal(app.requests[0]?.fields.stages, undefined);
	});

	test('asks the PDF app for a PDF/A when it is asked to', async () => {
		const { app, services } = withPdfApp();

		await exportPdf(services, KEYS.aap, 39, { pdfa: true });

		assert.equal(app.requests[0]?.fields.stages, '[{"op":"remediate","profile":"PDF/A-2b"}]');
	});

	test('returns nothing for a removal, and sends nothing to the PDF app', async () => {
		const { app, services } = withPdfApp();

		assert.equal(await exportPdf(services, KEYS.table, 3, { pdfa: false }), undefined);
		assert.equal(app.requests.length, 0);
	});

	test('throws the PdfError when the PDF app gives no PDF', async () => {
		const { services } = withPdfApp({ status: 500, text: 'Internal Server Error' });

		await assert.rejects(exportPdf(services, KEYS.aap, 39, { pdfa: false }), (error) => {
			assert.ok(isPdfError(error));
			assert.equal(error.status, 500);
			return true;
		});
	});
});
