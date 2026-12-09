// Makes the HTML document that a version of a page is shown in, the document that is sent to the PDF app, and the list
// of the files a version links to.
import { html } from '@itsy/html';
import { type Entry, entriesOf, type Archive, type Snapshot, type StoredFile } from '@navikt/navno-archive-client';
import { exportLine } from '../wording.ts';
import { renderDocument } from './renderDocument.ts';

/**
 * The headers of the document of a version. The document is content from the archive, so it runs no script, sends no
 * form, opens no window, and loads nothing but the font of the stylesheet. That holds in the frame of the viewer, and
 * when the URL of the document is opened on its own.
 */
export const DOCUMENT_HEADERS = {
	'content-type': 'text/html; charset=utf-8',
	'content-security-policy':
		"sandbox allow-same-origin; default-src 'none'; style-src 'unsafe-inline'; font-src https://cdn.nav.no",
	// The stylesheet is stored again each time the ingester starts, so the document of a version can change
	'cache-control': 'no-cache',
};

/**
 * Makes the HTML document of a version of a page: its archived HTML with the stylesheet of the archive, and with its
 * accordions closed. Undefined if the page has no such version, or the version is not a page: a `gone` or a `redirect`
 * snapshot has no HTML.
 *
 * @example
 * ```ts
 * await documentOf(archive, 'baf59cae-6de9-48fb-b8fb-4d873a275112:no', 12);
 * // '<!doctype html><html lang="no"><head>…<style>…</style></head><body><main>…</main></body></html>'
 * ```
 */
export const documentOf = async (archive: Archive, key: string, number: number): Promise<string | undefined> => {
	const [snapshot, css] = await Promise.all([archive.snapshot(key, number), archive.stylesheet()]);
	if (snapshot?.html === undefined) return undefined;
	return renderDocument(
		{ html: snapshot.html, title: snapshot.title ?? '', ...(snapshot.lang ? { lang: snapshot.lang } : {}) },
		{ css }
	);
};

/**
 * The stylesheet of the first line of a PDF, which is added after the stylesheet of the archive. A URL and a checksum
 * have no space to break the line at, so the line breaks inside a word that is wider than the page.
 */
export const EXPORT_CSS =
	'.export-line{margin:0 0 1.5rem;padding:0 0 .75rem;border-bottom:1px solid #cbd5e1;font-size:.8125rem;line-height:1.4;overflow-wrap:anywhere}';

/**
 * Makes the HTML document of a version that is sent to the PDF app: the document of `documentOf()` with every
 * accordion open, and a first line before `<main>` with the title, the URL, the period the version was in force and
 * its checksum. Undefined if the page has no such version, or the version is not a page. `entry` is the version in the
 * history of the page, with the time it was in force until.
 *
 * @example
 * ```ts
 * await pdfDocumentOf(archive, 'baf59cae-6de9-48fb-b8fb-4d873a275112:no', 39);
 * // {
 * // 	document: '<!doctype html><html lang="no">…<style>….export-line{…}</style></head><body><p class="export-line">Arbeidsavklaringspenger (AAP) · https://www.nav.no/aap · In force from 3 November 2026 at 16:07 (Norwegian time). …</p><main>…<details open="">…',
 * // 	entry: { number: 39, url: 'https://www.nav.no/aap', capturedAt: '2026-11-03T15:07:37.045Z', … },
 * // }
 * ```
 */
export const pdfDocumentOf = async (
	archive: Archive,
	key: string,
	number: number
): Promise<{ document: string; entry: Entry } | undefined> => {
	const [page, versions, snapshot, css] = await Promise.all([
		archive.page(key),
		archive.versions(key),
		archive.snapshot(key, number),
		archive.stylesheet(),
	]);
	const entry = entriesOf(versions).find((other) => other.number === number);
	if (page === undefined || entry === undefined || snapshot?.html === undefined) return undefined;
	// A version without a title has the title of the page, so the PDF still has one
	const title = snapshot.title ?? page.title ?? '';
	const line = html`<p class="export-line">${exportLine({ name: title, entry, hash: snapshot.hash, checkedAt: page.checkedAt })}</p>`;
	const document = renderDocument(
		{ html: line.markup + snapshot.html, title, ...(snapshot.lang ? { lang: snapshot.lang } : {}) },
		{ css: css + EXPORT_CSS, details: 'open' }
	);
	return { document, entry };
};

/** A file that a page links to, with the record of the file if the archive has it. */
export type LinkedFile = { url: string; name: string; id?: string; text: string; stored?: StoredFile };

/**
 * Lists the files that a snapshot links to, each with its record if the archive has the file. A snapshot lists its
 * files whether the archive has them or not, so each one is looked up.
 *
 * @example
 * ```ts
 * await linkedFilesOf(archive, snapshot);
 * // [{ url: 'https://www.nav.no/_/attachment/download/dd43500e-…/tall.pdf', name: 'tall.pdf', id: 'dd43500e-…', text: 'Tall (pdf)', stored: { sha256: '1d39…', size: 48213, … } }]
 * ```
 */
export const linkedFilesOf = async (archive: Archive, snapshot: Snapshot): Promise<LinkedFile[]> =>
	Promise.all(
		(snapshot.files ?? []).map(async ({ url, name, id, text }) => {
			const file: LinkedFile = { url, name, text };
			if (id !== undefined) file.id = id;
			// A file that is not an attachment in the CMS has no id, and the archive has it by its URL
			const stored = await archive.file(id ?? url);
			if (stored) file.stored = stored;
			return file;
		})
	);
