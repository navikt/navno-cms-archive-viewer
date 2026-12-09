// Starts the built app against the OpenSearch on this machine, with an archive of a test's own: the tests of screens
// 1 to 3 in this folder. The fake OpenSearch of `test/app/pages.test.ts` answers no search for words, so these tests
// read an archive in a real OpenSearch. `pnpm test:app:opensearch` builds the app first.
//
// `node --test` runs each test file in a process of its own, so each file sets `ARCHIVE_INDEX_PREFIX` to its own prefix
// before it imports the app.
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createArchive } from '@navikt/navno-archive-client';
import { PERIOD_FILTER } from '#lib/periodFilter.ts';
import { openSearchOptions } from '../../opensearch/setUp.ts';

type Handler = (request: IncomingMessage, response: ServerResponse, next: () => void) => void;

const listen = (server: Server) =>
	new Promise<number>((resolve) => {
		server.listen(0, '127.0.0.1', () => resolve((server.address() as AddressInfo).port));
	});

/**
 * Starts the built app on a port of its own, reading the indices with a prefix, and returns a function that asks it
 * for a path without following a redirect, a reader of the same indices, which gives a test what a screen has to show,
 * and a function that stops the server. With `siteOrigin`, the app and the reader read the URLs of the archive as URLs
 * on that origin: the app gets it as `ARCHIVE_SITE_ORIGIN`.
 *
 * @example
 * ```ts
 * const app = await startApp('viewer-test-app-search-');
 * const response = await app.get('/search?q=aap'); // the answer of the app, with status 200
 * await app.archive.search({ text: 'aap' }); // what the screen shows
 * app.close();
 * ```
 */
export const startApp = async (prefix: string, { siteOrigin }: { siteOrigin?: string } = {}) => {
	let handler: Handler | undefined;
	const server = createServer((request, response) => {
		handler?.(request, response, () => {
			response.statusCode = 404;
			response.end();
		});
	});
	const origin = `http://127.0.0.1:${await listen(server)}`;
	// The built app reads ORIGIN and the variables of `src/env.ts` when it is imported
	process.env.ORIGIN = origin;
	process.env.ARCHIVE_INDEX_PREFIX = prefix;
	if (siteOrigin !== undefined) process.env.ARCHIVE_SITE_ORIGIN = siteOrigin;
	// The path is put together here, so that TypeScript doesn't look for the types of a file that `pnpm build` makes
	({ handler } = (await import(new URL('../../../build/handler.js', import.meta.url).href)) as { handler: Handler });

	return {
		get: (path: string) => fetch(`${origin}${path}`, { redirect: 'manual' }),
		archive: createArchive({
			...openSearchOptions,
			indexPrefix: prefix,
			periodFilter: PERIOD_FILTER,
			...(siteOrigin === undefined ? {} : { siteOrigin }),
		}),
		close: () => server.close(),
	};
};

/**
 * Writes a text as the HTML of the app writes it in an attribute: `&` and `"` as entities.
 *
 * @example
 * `inAttribute('/search?q=a&page=2')` → `'/search?q=a&amp;page=2'`
 */
export const inAttribute = (text: string) => text.replaceAll('&', '&amp;').replaceAll('"', '&quot;');

/**
 * Returns the text of a part of the HTML: without its tags and the comments that Svelte writes, with each run of
 * white space as one space, and with the entities of `&`, `<` and `>` as the characters.
 *
 * @example
 * `textOf('<p>Hits <!---->1&amp;2</p>')` → `'Hits 1&2'`
 */
export const textOf = (html: string) =>
	html
		.replaceAll(/<!--[\s\S]*?-->/g, '')
		.replaceAll(/<[^>]+>/g, '')
		.replaceAll(/\s+/g, ' ')
		.replaceAll('&lt;', '<')
		.replaceAll('&gt;', '>')
		.replaceAll('&quot;', '"')
		.replaceAll('&#39;', "'")
		.replaceAll('&amp;', '&')
		.trim();

/** Counts how many times a text is in the HTML. */
export const countOf = (html: string, text: string) => html.split(text).length - 1;
