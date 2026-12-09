// Runs for every request to the server. It gives the load functions and the endpoints the reader of the archive, as
// `locals.archive`, the client of the PDF app, as `locals.pdf`, and the store of the bytes of files, as `locals.files`,
// so that none of them imports them: a test calls them with an archive, a PDF app and a store of its own.
import {
	ARCHIVE_BUCKET,
	ARCHIVE_INDEX_PREFIX,
	ARCHIVE_SITE_ORIGIN,
	OPEN_SEARCH_PASSWORD,
	OPEN_SEARCH_URI,
	OPEN_SEARCH_USERNAME,
	PDF_GENERATOR_URL,
} from '$app/env/private';
import type { Handle } from '@sveltejs/kit/hooks';
import { PERIOD_FILTER } from '#lib/periodFilter.ts';
import { createArchive } from '@navikt/navno-archive-client';
import { createPdfMaker } from '@navikt/navno-archive-client/pdf';
import { fileStoreFor } from '#lib/server/fileStore.ts';

const archive = createArchive({
	url: OPEN_SEARCH_URI,
	username: OPEN_SEARCH_USERNAME,
	password: OPEN_SEARCH_PASSWORD,
	indexPrefix: ARCHIVE_INDEX_PREFIX,
	// The heading of the filter on screen 2 is written from the same constant, so the screen says what the search does
	periodFilter: PERIOD_FILTER,
	// Without the variable, the origin of nav.no, which is the default of the reader. An empty string is not an origin.
	...(ARCHIVE_SITE_ORIGIN === '' ? {} : { siteOrigin: ARCHIVE_SITE_ORIGIN }),
});

// Without the URL of the PDF app, the viewer exports nothing: the route of the export answers 503
const pdf = PDF_GENERATOR_URL === '' ? undefined : createPdfMaker({ url: PDF_GENERATOR_URL });

// Without ARCHIVE_BUCKET, the viewer opens no file: the route of a file answers 503
const files = fileStoreFor(ARCHIVE_BUCKET);

export const handle: Handle = ({ event, resolve }) => {
	event.locals.archive = archive;
	if (pdf !== undefined) event.locals.pdf = pdf;
	if (files !== undefined) event.locals.files = files;
	return resolve(event);
};
