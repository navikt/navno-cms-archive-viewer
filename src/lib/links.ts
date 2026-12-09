// The URLs of the viewer.
//
//   /                                        the start page: the search field, and the form "Open a historical page"
//   /search?q=aap&from=2025-01-01&page=2     the hits of a search, with its filters and its sorting. The parameters
//                                            are in `src/lib/searchUrl.ts`
//   /open?url=www.nav.no%2Faap&on=2026-11-27 the page that had a URL on a date: a redirect to the page, or why the
//                                            archive has none
//   /page/<key>                              a page, with its newest entry shown
//   /page/<key>/2026-11-03T15:07:37Z         a page, with the entry that was in force at that time shown: the lasting
//                                            link to an entry. A time in whole seconds means the whole second. Any
//                                            other time than the time of an entry is redirected to the URL of the entry
//   /page/<key>?on=2023-06-01                a page, with the entry that was in force when a date ended in Norway shown
//   …?tab=files, …?tab=linked                the same, with the Files tab or the Linked from tab of the side panel open
//   …?search=q%3Daap%26page%3D2              the same, opened from a hit: the query string of the search, which the
//                                            breadcrumb links back to
//   …?export=pdf                             the same, with the dialog "Export as PDF" over it
//   …?tab=files&file=<id>                    the same, with a file opened in the Files tab: its checksum, and the
//                                            preview of a PDF
//   /document/<key>/<number>                 the archived page itself, as an HTML document for the frame
//   /export/<key>/<number>                   the PDF of a version, as a file to save. `?pdfa=on` makes it PDF/A
//   /file/<id>/<name>                        the bytes of a file that a page links to: a PDF to preview inline, and
//                                            any other file to save. `?download` always sends it to save

/**
 * The URL of the old CMS archive, which has nav.no from before 2019: the site "nav.no (før 2019)" of `legacy-archive`
 * in navno-cms-archive, in prod. Dev has the same archive at another URL, which the viewer doesn't link to.
 */
export const OLD_ARCHIVE_URL = 'https://cms-arkiv.ansatt.nav.no/sbs';

/** A tab of the side panel. */
export type Tab = 'source' | 'files' | 'linked';

/**
 * Reads the tab from the `tab` parameter of a URL. Any other value than `files` and `linked` is the first tab.
 *
 * @example
 * `tabOf('linked')` → `'linked'`
 *
 * `tabOf(null)` → `'source'`
 */
export const tabOf = (value: string | null | undefined): Tab =>
	value === 'files' || value === 'linked' ? value : 'source';

/**
 * Writes a page key as one segment of a path. A key has a colon, as in `baf59cae-…:no`, which is allowed in a path. A
 * key that is made from a path has slashes, and they are written as %2F.
 *
 * @example
 * `segmentOf('path:/aap')` → `'path:%2Faap'`
 */
export const segmentOf = (key: string): string => encodeURIComponent(key).replaceAll('%3A', ':');

/**
 * Returns the URL of a page in the viewer. `time` is the time of an entry, as `entry.time` has it. `search` is the query
 * string of the search that the page was opened from, without `?`. An empty one is written too: it is the search
 * without words.
 *
 * @example
 * `pageHref('baf59cae-6de9-48fb-b8fb-4d873a275112:no')` → `'/page/baf59cae-6de9-48fb-b8fb-4d873a275112:no'`
 *
 * `pageHref('baf59cae-6de9-48fb-b8fb-4d873a275112:no', { time: '2026-11-03T15:07:37Z', tab: 'linked' })`
 * → `'/page/baf59cae-6de9-48fb-b8fb-4d873a275112:no/2026-11-03T15:07:37Z?tab=linked'`
 *
 * `pageHref('baf59cae-…:no', { on: '2023-06-01' })` → `'/page/baf59cae-…:no?on=2023-06-01'`
 *
 * `pageHref('a:no', { time: '2024-02-02T09:00:00.000Z', search: 'q=arbeidsevne&page=2' })`
 * → `'/page/a:no/2024-02-02T09:00:00.000Z?search=q%3Darbeidsevne%26page%3D2'`
 *
 * `pageHref('a:no', { search: '' })` → `'/page/a:no?search='`
 */
export const pageHref = (
	key: string,
	{ time, on, tab, search }: { time?: string; on?: string; tab?: Tab; search?: string } = {}
): string => {
	const query = new URLSearchParams();
	if (on) query.set('on', on);
	if (tab && tab !== 'source') query.set('tab', tab);
	if (search !== undefined) query.set('search', search);
	const queryString = query.size > 0 ? `?${query}` : '';
	// A time has only digits, `-`, `T`, `:`, `.` and `Z`, which a path has as they are
	return `/page/${segmentOf(key)}${time === undefined ? '' : `/${time}`}${queryString}`;
};

/**
 * Returns the URL of the HTML document of a version, which the frame on the page shows.
 *
 * @example
 * `documentHref('baf59cae-…:no', 12)` → `'/document/baf59cae-…:no/12'`
 */
export const documentHref = (key: string, number: number): string => `/document/${segmentOf(key)}/${number}`;

/**
 * Returns the URL of the PDF of a version.
 *
 * @example
 * `exportHref('baf59cae-6de9-48fb-b8fb-4d873a275112:no', 39)` → `'/export/baf59cae-6de9-48fb-b8fb-4d873a275112:no/39'`
 *
 * `exportHref('path:/sok?ord=aap', 2)` → `'/export/path:%2Fsok%3Ford%3Daap/2'`
 */
export const exportHref = (key: string, number: number): string => `/export/${segmentOf(key)}/${number}`;

// The parameter that opens the dialog "Export as PDF", and its value
const EXPORT_PARAMETER = 'export';
const EXPORT_VALUE = 'pdf';

// Writes the path and the query string of a URL, without `?` when the query string is empty.
//
// `pathAndQuery('/page/k:no', new URLSearchParams('tab=files'))` → `'/page/k:no?tab=files'`
const pathAndQuery = (path: string, query: URLSearchParams) => (query.size > 0 ? `${path}?${query}` : path);

/**
 * Returns the path and the query string of a URL with the dialog "Export as PDF" open: with `export=pdf`, and every
 * other parameter as it was.
 *
 * @example
 * `withExport(new URL('http://v.test/page/k:no/2026-11-03T15:07:37Z?tab=files'))` → `'/page/k:no/2026-11-03T15:07:37Z?tab=files&export=pdf'`
 */
export const withExport = (url: URL): string => {
	const query = new URLSearchParams(url.search);
	query.set(EXPORT_PARAMETER, EXPORT_VALUE);
	return pathAndQuery(url.pathname, query);
};

/**
 * Returns the path and the query string of a URL with the dialog "Export as PDF" closed: without `export`, and with
 * every other parameter as it was.
 *
 * @example
 * `withoutExport(new URL('http://v.test/page/k:no/2026-11-03T15:07:37Z?tab=files&export=pdf'))` → `'/page/k:no/2026-11-03T15:07:37Z?tab=files'`
 *
 * `withoutExport(new URL('http://v.test/page/k:no?export=pdf'))` → `'/page/k:no'`
 */
export const withoutExport = (url: URL): string => {
	const query = new URLSearchParams(url.search);
	query.delete(EXPORT_PARAMETER);
	return pathAndQuery(url.pathname, query);
};

/**
 * Tells whether a URL has the dialog "Export as PDF" open: whether it has `export=pdf`.
 *
 * @example
 * `isExportOpen(new URL('http://v.test/page/k:no?export=pdf'))` → `true`
 *
 * `isExportOpen(new URL('http://v.test/page/k:no?export=zip'))` → `false`
 */
export const isExportOpen = (url: URL): boolean => url.searchParams.get(EXPORT_PARAMETER) === EXPORT_VALUE;

/**
 * Returns the URL of the bytes of a file that a page links to. `id` is the id of the record of the file: `<content
 * id>:<fingerprint>` for an attachment in the CMS, and the URL of the file for any other file. `name` is the name of the
 * file, which the route doesn't read: it is there for people, and for the name that a PDF viewer offers when it saves.
 * With `download`, the route always sends the file to save.
 *
 * @example
 * `fileHref('dd43500e-b26c-4b88-bdaf-1038b63c7ef4:17abb5180c9ca9ecc0b5b2dbb5908b8ed115ae7d', 'tall.pdf')`
 * → `'/file/dd43500e-b26c-4b88-bdaf-1038b63c7ef4:17abb5180c9ca9ecc0b5b2dbb5908b8ed115ae7d/tall.pdf'`
 *
 * `fileHref('https://www.nav.no/x/tall.pdf', 'Søknad 2019.pdf', { download: true })`
 * → `'/file/https:%2F%2Fwww.nav.no%2Fx%2Ftall.pdf/S%C3%B8knad%202019.pdf?download'`
 */
export const fileHref = (id: string, name: string, { download = false }: { download?: boolean } = {}): string =>
	`/file/${segmentOf(id)}/${encodeURIComponent(name)}${download ? '?download' : ''}`;

// The parameter that has the id of the file that is opened in the Files tab
const FILE_PARAMETER = 'file';

/**
 * Returns the path and the query string of a URL with a file opened in the Files tab: with `file=<id>`, and every
 * other parameter as it was.
 *
 * @example
 * `withFile(new URL('http://v.test/page/k:no/2019-12-01T19:46:03Z?tab=files'), 'dd43500e:17ab')`
 * → `'/page/k:no/2019-12-01T19:46:03Z?tab=files&file=dd43500e%3A17ab'`
 */
export const withFile = (url: URL, id: string): string => {
	const query = new URLSearchParams(url.search);
	query.set(FILE_PARAMETER, id);
	return pathAndQuery(url.pathname, query);
};

/**
 * Returns the path and the query string of a URL with no file opened: without `file`, and with every other parameter
 * as it was.
 *
 * @example
 * `withoutFile(new URL('http://v.test/page/k:no?tab=files&file=a%3Ab&search=q%3Daap'))` → `'/page/k:no?tab=files&search=q%3Daap'`
 */
export const withoutFile = (url: URL): string => {
	const query = new URLSearchParams(url.search);
	query.delete(FILE_PARAMETER);
	return pathAndQuery(url.pathname, query);
};

/**
 * Returns the id of the file that a URL has opened in the Files tab, or undefined when it has none.
 *
 * @example
 * `openedFileOf(new URL('http://v.test/page/k:no?tab=files&file=a%3Ab'))` → `'a:b'`
 *
 * `openedFileOf(new URL('http://v.test/page/k:no?file='))` → `undefined`
 */
export const openedFileOf = (url: URL): string | undefined => url.searchParams.get(FILE_PARAMETER) || undefined;

/**
 * Writes a URL without its scheme, as the screens write a URL in a list or in a label.
 *
 * @example
 * `withoutScheme('https://www.nav.no/aap')` → `'www.nav.no/aap'`
 *
 * `withoutScheme('http://www.nav.no/aap')` → `'www.nav.no/aap'`
 */
export const withoutScheme = (url: string): string => url.replace(/^https?:\/\//, '');

/**
 * Returns the content id in the key of a page, or undefined for a key that is made from a path. A key is
 * `<content id>:<layer>`, or `path:<path and query>` for a page that has no content id.
 *
 * @example
 * `contentIdOf('baf59cae-6de9-48fb-b8fb-4d873a275112:no')` → `'baf59cae-6de9-48fb-b8fb-4d873a275112'`
 *
 * `contentIdOf('path:/sok?ord=aap')` → `undefined`
 */
export const contentIdOf = (key: string): string | undefined => {
	if (key.startsWith('path:')) return undefined;
	const colon = key.lastIndexOf(':');
	return colon > 0 ? key.slice(0, colon) : undefined;
};
