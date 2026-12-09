// The environment variables of the app. SvelteKit checks them when the app starts, and offers them as
// `$app/env/private`, which only code on the server can import.
import { building } from '$app/env';
import { defineEnvVars } from '@sveltejs/kit/env';
import * as s from '@itsy/speck';

// SvelteKit also checks the variables when the app is built, because it runs the app then to read its routes. Nais
// sets these variables in the pod, and the machine that builds the image doesn't have them. So a variable is checked
// when the app runs, and is an empty string while it is built. SvelteKit's documentation has `building` for this.
//
// `whenRunning(s.string(s.url()))('http://localhost:9200')` → `'http://localhost:9200'`
// `whenRunning(s.string(s.url()))(undefined)` → throws when the app runs, and returns `''` while it is built
const whenRunning = (schema: s.Schema<string>) => (value: string | undefined) =>
	building ? '' : s.parse(schema, value);

export const variables = defineEnvVars({
	OPEN_SEARCH_URI: {
		schema: whenRunning(s.string(s.url())),
		description: 'The URI of the OpenSearch instance. Nais sets it.',
	},
	OPEN_SEARCH_USERNAME: {
		schema: whenRunning(s.string(s.minLength(1))),
		description: 'The username for OpenSearch. Nais sets it.',
	},
	OPEN_SEARCH_PASSWORD: {
		schema: whenRunning(s.string(s.minLength(1))),
		description: 'The password for OpenSearch. Nais sets it.',
	},
	ARCHIVE_INDEX_PREFIX: {
		// Not required: without it, the reader reads the indices of the archive, such as `ingestion-pages-v1`
		schema: (value: string | undefined) => value ?? '',
		description:
			'Written before the name of each index, as the `indexPrefix` of the sink in the ingester. Empty when it is not set. The tests of the screens set it, to read an archive of their own.',
	},
	PDF_GENERATOR_URL: {
		// Not required: without it, the viewer exports nothing, and the button "Export as PDF" says why
		schema: (value: string | undefined) =>
			value === undefined || value === '' ? '' : s.parse(s.string(s.url()), value),
		description:
			'The URL of the PDF app, navno-cms-archive-pdf-generator. Without it, the viewer exports nothing. On Nais it is http://navno-cms-archive-pdf-generator.',
	},
	ARCHIVE_SITE_ORIGIN: {
		// Not required: without it, the reader reads the URLs of the archive as URLs on https://www.nav.no.
		// `createArchive()` in `hooks.server.ts` checks the value when the app starts, and throws for a value that is not
		// an origin, with the value in the message.
		schema: (value: string | undefined) => value ?? '',
		description:
			'The origin that the URLs in the archive have, as the `PUBLIC_ORIGIN` of the replay in the ingester: https://www.ekstern.dev.nav.no for the test archive in dev. Without it, https://www.nav.no.',
	},
	ARCHIVE_BUCKET: {
		// Not required: without it, the viewer opens no file, and the Files tab says why. `fileStoreFor()` reads the value
		// when the app starts, and throws for `gs://` with something that is not the name of a bucket.
		schema: (value: string | undefined) => value ?? '',
		description:
			'Where the bytes of the files are: `gs://<bucket>` on Nais, or a directory on this machine. Without it, the viewer opens no file.',
	},
});
