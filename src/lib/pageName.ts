// The name that the viewer shows for a page.

/**
 * Returns the title of a page without the name of the site. The title of a page on nav.no ends with ` - nav.no`: on
 * 2026-12-06, the titles of all 202 pages in the archive on the developer's machine did.
 *
 * @example
 * `pageNameOf('Arbeidsavklaringspenger (AAP) - nav.no')` → `'Arbeidsavklaringspenger (AAP)'`
 *
 * `pageNameOf('Kontakt oss')` → `'Kontakt oss'`
 */
export const pageNameOf = (title: string): string => title.replace(/ - nav\.no$/, '');
