// Wraps an archived page in an HTML document that a browser can show.
//
// This file is a copy of `src/parser/document.ts` in navno-cms-archive-ingestion, as it was at 62cd20c. Nothing in
// that repository is published as a package. The ingester makes the `.html` files of its directory sink with its own
// copy. The viewer makes the document for the screen and the document for a PDF with this one, so the two are the
// same. When the function changes in the ingester, change it here too.
import { raw } from '@itsy/html';
import { frame } from '@itsy/html/frame';

/** The options of `renderDocument()`. */
export type DocumentOptions = {
	/** The stylesheet to show the page with, as CSS text. The archive has it: `archive.stylesheet()` returns it. */
	css: string;
	/**
	 * @default 'closed'
	 * Whether every `<details>` in the page is open or closed when the document is shown. The accordion items of a
	 * page are `<details>` elements, and nav.no shows them closed.
	 *
	 * With the stylesheet of the archive, a closed `<details>` is still printed with its content. That rule applies to
	 * print media, and only in Chrome and Edge from version 131, Firefox from 143 and Safari from 18.4. A document
	 * that is made with `'open'` has all the content wherever it is shown or printed.
	 */
	details?: 'open' | 'closed';
};

// Opens or closes every <details> in archived HTML. It relies on how the ingester writes a tag: `<` and `>` are
// escaped everywhere else, and an attribute without a value is written as `open=""`.
//
// `setDetails('<details open=""><summary>…', 'closed')` → `'<details><summary>…'`
// `setDetails('<details id="a"><summary>…', 'open')` → `'<details id="a" open=""><summary>…'`
const setDetails = (html: string, state: 'open' | 'closed'): string =>
	html.replaceAll(/<details\b[^>]*>/g, (tag) => {
		const closedTag = tag.replace(' open=""', '');
		return state === 'closed' ? closedTag : closedTag.replace(/>$/, ' open="">');
	});

/**
 * Wraps an archived page in a complete HTML document, which can be opened in a browser or shown in an iframe.
 *
 * @example
 * ```ts
 * renderDocument({ html: '<main><h1>AAP</h1></main>', title: 'AAP - nav.no', lang: 'no' }, { css: 'h1 { margin: 0 }' });
 * ```
 *
 * returns this, on one line:
 *
 * ```html
 * <!doctype html><html lang="no"><head><meta charset="utf-8">
 * <meta name="viewport" content="width=device-width, initial-scale=1"><title>AAP - nav.no</title>
 * <style>h1 { margin: 0 }</style></head><body><main><h1>AAP</h1></main></body></html>
 * ```
 *
 * `frame()` from `@itsy/html` writes the document, and escapes the title and the language.
 *
 * The accordions of the page are closed in the document. With `details: 'open'` they are open:
 *
 * ```ts
 * const page = { html: '<main><details open=""><summary><h2>Hvem kan få?</h2></summary><p>Alle.</p></details></main>', title: 'AAP' };
 *
 * renderDocument(page, { css });
 * // … <main><details><summary><h2>Hvem kan få?</h2></summary><p>Alle.</p></details></main> …
 *
 * renderDocument(page, { css, details: 'open' });
 * // … <main><details open=""><summary><h2>Hvem kan få?</h2></summary><p>Alle.</p></details></main> …
 * ```
 *
 * @param page The stored fields of a snapshot. `lang` is `no` when it isn't given.
 */
export const renderDocument = (
	page: { html: string; title: string; lang?: string },
	{ css, details = 'closed' }: DocumentOptions
): string =>
	frame({
		lang: page.lang ?? 'no',
		title: page.title,
		head: { tag: 'style', body: raw(css) },
		// The archived HTML is markup already, and it has its own <main>
		content: raw(setDetails(page.html, details)),
		main: false,
	}).markup;
