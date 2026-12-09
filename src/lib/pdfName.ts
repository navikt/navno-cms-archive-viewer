// The name of the file that a version of a page is exported to as a PDF.
import { fileTime } from './format.ts';

// The most characters that the part of the name from the path has. A longer path keeps its end: many long paths on
// nav.no start with the same words, such as `no-nav-og-samfunn-statistikk-`, and differ at the end.
const MOST_PATH_CHARACTERS = 60;

// The name of the path `/` of the site
const FRONT_PAGE = 'nav-no';

// Writes the path of a URL with the letters a to z, the digits and `-` only. Norwegian letters are written as they are
// in a URL on nav.no, `æ` as `ae`, `ø` as `o` and `å` as `a`, and every other run of characters is one `-`.
//
// `pathPart('https://www.nav.no/s%C3%B8knad-%C3%A5rsak?x=1')` → `'soknad-arsak'`
//
// `pathPart('https://www.nav.no/')` → `''`
const pathPart = (url: string): string => {
	const { pathname } = new URL(url);
	let path = pathname;
	try {
		path = decodeURIComponent(pathname);
	} catch {
		// A `%` that is not an escape is written as it is, and becomes a `-` with the characters after it
	}
	return path
		.toLowerCase()
		.replaceAll('æ', 'ae')
		.replaceAll('ø', 'o')
		.replaceAll('å', 'a')
		.replaceAll(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '');
};

// Shortens the part of the name from the path to its last 60 characters, from the start of a word: the word that the
// 60 characters start inside of is left out. One word of more than 60 characters keeps its last 60.
//
// `shortened('a'.repeat(10) + '-' + 'b'.repeat(55))` → `'b'.repeat(55)`
const shortened = (part: string): string => {
	if (part.length <= MOST_PATH_CHARACTERS) return part;
	// With the character before the last 60, a `-` there means that the 60 start at a word
	const tail = part.slice(-(MOST_PATH_CHARACTERS + 1));
	const dash = tail.indexOf('-');
	return dash === -1 ? tail.slice(1) : tail.slice(dash + 1);
};

/**
 * Makes the name of the PDF of a version: the path of its URL, and the date and the time of day in Norway that the
 * version is from. The path is decoded and lower-cased, `æ`, `ø` and `å` are written as `ae`, `o` and `a`, and every
 * run of other characters than `a` to `z` and `0` to `9` is one `-`. A path of more than 60 such characters keeps its
 * last 60, from the start of a word. The query string is left out, and the path `/` is `nav-no`. The name has only
 * ASCII characters.
 *
 * @example
 * `pdfNameOf('https://www.nav.no/aap', '2026-11-03T15:07:37.045Z')` → `'aap_2026-11-03_1607.pdf'`
 *
 * `pdfNameOf('https://www.nav.no/s%C3%B8knad-%C3%A5rsak', '2025-07-01T11:00:00.000Z')` → `'soknad-arsak_2025-07-01_1300.pdf'`
 *
 * `pdfNameOf('https://www.nav.no/', '2025-03-01T11:00:00.000Z')` → `'nav-no_2025-03-01_1200.pdf'`
 *
 * `pdfNameOf('https://www.nav.no/sok?ord=aap', '2025-07-01T11:00:00.000Z')` → `'sok_2025-07-01_1300.pdf'`
 *
 * @param url The URL of the version
 * @param capturedAt The time of the version
 */
export const pdfNameOf = (url: string, capturedAt: string): string =>
	`${shortened(pathPart(url)) || FRONT_PAGE}_${fileTime(capturedAt)}.pdf`;
