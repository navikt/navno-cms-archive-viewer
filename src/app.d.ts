// The types that SvelteKit reads for this app.
import type { Archive, Coverage } from '@navikt/navno-archive-client';
import type { FileStore } from '@navikt/navno-archive-client/files';
import type { PdfMaker } from '@navikt/navno-archive-client/pdf';
import type { Details } from '#lib/history.ts';

declare global {
	namespace App {
		interface Locals {
			/** The reader of the archive. `hooks.server.ts` sets it for every request. */
			archive: Archive;
			/** The client of the PDF app. `hooks.server.ts` sets it when `PDF_GENERATOR_URL` is set, and not otherwise. */
			pdf?: PdfMaker;
			/** Where the bytes of files are read from. `hooks.server.ts` sets it when `ARCHIVE_BUCKET` is set, and not otherwise. */
			files?: FileStore;
		}
		// What `page.data` has on some pages. The layout of a page reads the first four to mark the entry that is shown,
		// and to write the reference of it.
		interface PageData {
			/** The number of the entry that is shown */
			number?: number;
			/** The date that the entry was found by, as yyyy-mm-dd */
			on?: string;
			/** The date in Norway when the server loaded the entry, as yyyy-mm-dd */
			today?: string;
			/** What the archive has about the version that is shown. A removal or a redirect has none. */
			details?: Details;
			/** What the archive covers. The start page has it, and the top bar writes the month it starts in from it. */
			coverage?: Coverage;
		}
	}
}
