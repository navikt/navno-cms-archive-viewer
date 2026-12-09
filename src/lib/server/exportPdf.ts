// Makes the PDF of one version of a page. The route `/export/<key>/<number>` calls it, and so can an export of many
// versions later, once for each version.
import { pdfNameOf } from '../pdfName.ts';
import type { Archive } from '@navikt/navno-archive-client';
import type { PdfMaker } from '@navikt/navno-archive-client/pdf';
import { pdfDocumentOf } from './document.ts';

/**
 * Makes the PDF of a version of a page, with the name of its file. Undefined if the page has no such version, or the
 * version is not a page. Throws the `PdfError` of `pdfOf()` when the PDF app gives no PDF.
 *
 * @example
 * ```ts
 * await exportPdf({ archive, pdf }, 'baf59cae-6de9-48fb-b8fb-4d873a275112:no', 39, { pdfa: false });
 * // { name: 'aap_2026-11-03_1607.pdf', bytes: Uint8Array(…) }, where the bytes start with `%PDF-`
 * ```
 */
export const exportPdf = async (
	{ archive, pdf }: { archive: Archive; pdf: PdfMaker },
	key: string,
	number: number,
	{ pdfa }: { pdfa: boolean }
): Promise<{ name: string; bytes: Uint8Array<ArrayBuffer> } | undefined> => {
	const made = await pdfDocumentOf(archive, key, number);
	if (made === undefined) return undefined;
	const bytes = await pdf.pdfOf(made.document, { pdfa });
	return { name: pdfNameOf(made.entry.url, made.entry.capturedAt), bytes };
};
