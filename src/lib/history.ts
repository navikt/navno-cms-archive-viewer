// The history of a page, made from the list of its snapshots: what changed at each one, how long each one was on the
// site, and which one was on the site at a time or on a date. Nothing here makes a request, so the server and the
// browser can both use it.
import { type Entry, lastMillisecondOf, type Snapshot } from '@navikt/navno-archive-client';
import { dateInNorway, longDate, longDateTime, yearOf } from './format.ts';

/**
 * Writes why `shownEntry()` found nothing for a URL.
 *
 * @example
 * `noEntryMessage({ time: '14' })` → `'The link does not end with a time. A link to a version ends with a time such as 2026-11-03T15:07:37Z.'`
 *
 * `noEntryMessage({ time: '2021-01-01T00:00:00Z' })` → `'The archive has nothing of this page from 1 January 2021 at 01:00 or earlier.'`
 *
 * `noEntryMessage({ on: '2021-01-01' })` → `'The archive has nothing of this page from 1 January 2021 or earlier.'`
 */
export const noEntryMessage = ({ time, on }: { time?: string; on?: string }): string => {
	if (time !== undefined) {
		return lastMillisecondOf(time) === undefined
			? 'The link does not end with a time. A link to a version ends with a time such as 2026-11-03T15:07:37Z.'
			: `The archive has nothing of this page from ${longDateTime(time)} or earlier.`;
	}
	if (on !== undefined) return `The archive has nothing of this page from ${longDate(on)} or earlier.`;
	return 'The archive has no version of this page.';
};

/**
 * Returns the entry before and the entry after an entry in time.
 *
 * @example
 * `neighboursOf([third, second, first], second)` → `{ older: first, newer: third }`
 */
export const neighboursOf = (entries: Entry[], entry: Entry): { older?: Entry; newer?: Entry } => {
	const index = entries.findIndex((other) => other.number === entry.number);
	const older: Entry | undefined = entries[index + 1];
	const newer: Entry | undefined = entries[index - 1];
	return { ...(older ? { older } : {}), ...(newer ? { newer } : {}) };
};

/**
 * Returns the nearest version before an entry, and the nearest version after it. A removal or a redirect next to the
 * entry is passed over: only an entry that is a page is a version.
 *
 * @example
 * For a history of a version (1), a redirect (2), a removal (3) and a version (4), the newest first:
 *
 * `pagesAround(entries, removal)` → `{ before: entry 1, after: entry 4 }`
 *
 * `pagesAround(entries, entry 4)` → `{ before: entry 1 }`
 *
 * @param entries The history of the page, the newest first
 */
export const pagesAround = (entries: Entry[], entry: Entry): { before?: Entry; after?: Entry } => {
	const index = entries.findIndex((other) => other.number === entry.number);
	const before = entries.slice(index + 1).find((other) => other.status === 'page');
	const after = entries.slice(0, index).findLast((other) => other.status === 'page');
	return { ...(before ? { before } : {}), ...(after ? { after } : {}) };
};

/**
 * Returns the date that a screen shows a page on, as `yyyy-mm-dd`: the date that was asked for, but at most today; for
 * the newest entry, the date the page was last checked; and for an older entry, the date of the entry.
 *
 * @example
 * For the newest entry of /aap, checked at `2026-12-05T01:11:00.000Z`, with `today` `'2026-12-07'`:
 *
 * `shownDate(entry, { checkedAt, today })` → `'2026-12-05'`
 *
 * `shownDate(entry, { on: '2026-11-27', checkedAt, today })` → `'2026-11-27'`
 *
 * `shownDate(entry, { on: '2030-01-01', checkedAt, today })` → `'2026-12-07'`, because the archive doesn't say what a
 * page will be
 *
 * For the entry from `2026-08-15T05:00:00.000Z`, `shownDate(entry, { checkedAt, today })` → `'2026-08-15'`
 */
export const shownDate = (
	entry: Entry,
	{ on, checkedAt, today }: { on?: string | undefined; checkedAt: string; today: string }
): string => {
	// Both are written as `yyyy-mm-dd`, so the order of the strings is the order of the dates
	if (on !== undefined) return on > today ? today : on;
	return dateInNorway(Date.parse(entry.until === undefined ? checkedAt : entry.capturedAt));
};

/**
 * Groups the entries of a history by the year they are from, in Norwegian time.
 *
 * @example
 * `yearsOf(entries)` → `[{ year: 2026, entries: […] }, { year: 2025, entries: […] }]`
 *
 * @param entries The history of the page, the newest first
 */
export const yearsOf = (entries: Entry[]): { year: number; entries: Entry[] }[] => {
	const years: { year: number; entries: Entry[] }[] = [];
	for (const entry of entries) {
		const year = yearOf(entry.capturedAt);
		const last = years.at(-1);
		if (last?.year === year) last.entries.push(entry);
		else years.push({ year, entries: [entry] });
	}
	return years;
};

/**
 * Whether an entry is a redirect to its own URL. The ingester stores a redirect without a `location` header as a
 * redirect to the URL itself, so such a redirect has no other page to open.
 *
 * @example
 * `redirectsToItself({ status: 'redirect', url: 'https://www.nav.no/selv', location: 'https://www.nav.no/selv', … })` → `true`
 *
 * `redirectsToItself({ status: 'redirect', url: 'https://www.nav.no/selv', … })`, without a location → `true`
 *
 * `redirectsToItself({ status: 'redirect', url: 'https://www.nav.no/nn/hjelpemiddel', location: 'https://www.nav.no/hjelpemidler/nn', … })` → `false`
 *
 * `redirectsToItself({ status: 'page', … })` → `false`
 */
export const redirectsToItself = (entry: Entry): boolean =>
	entry.status === 'redirect' && (entry.location ?? entry.url) === entry.url;

/**
 * The years of a history that the user has opened (`true`) or closed (`false`) by hand. A year that is not in it is
 * as `isYearOpen()` decides.
 */
export type YearChoices = Partial<Record<number, boolean>>;

/**
 * Whether a year of the history is open: as the user left it, or else when it is the year of the entry that is shown.
 * When no entry is shown, the newest year is open.
 *
 * @example
 * `isYearOpen(2026, { choices: {}, shownYear: 2026, newestYear: 2026 })` → `true`
 *
 * `isYearOpen(2026, { choices: {}, shownYear: 2025, newestYear: 2026 })` → `false`
 *
 * `isYearOpen(2026, { choices: { 2026: false }, shownYear: 2026, newestYear: 2026 })` → `false`
 *
 * `isYearOpen(2026, { choices: {}, shownYear: undefined, newestYear: 2026 })` → `true`
 *
 * @param year The year of the history
 * @param context.choices The years that the user has opened or closed
 * @param context.shownYear The year of the entry that is shown, if one is
 * @param context.newestYear The year of the newest entry in the list
 */
export const isYearOpen = (
	year: number,
	{
		choices,
		shownYear,
		newestYear,
	}: { choices: YearChoices; shownYear: number | undefined; newestYear: number | undefined }
): boolean => choices[year] ?? year === (shownYear ?? newestYear);

/**
 * Returns the choices after a year of the history was opened or closed. The browser reports a change that the page
 * makes itself in the same way as a change by the user, so a change to the state that `isYearOpen()` gives the year
 * is the page's own, and is not recorded.
 *
 * @example
 * `yearChoicesAfterToggle(2025, true, { choices: {}, shownYear: 2025, newestYear: 2026 })` → `{}`, the year of the
 * entry that is shown was opened by the page
 *
 * `yearChoicesAfterToggle(2025, false, { choices: {}, shownYear: 2025, newestYear: 2026 })` → `{ 2025: false }`, the
 * user closed it
 *
 * `yearChoicesAfterToggle(2024, true, { choices: {}, shownYear: 2025, newestYear: 2026 })` → `{ 2024: true }`
 *
 * @param open Whether the year is open now
 * @param context What `isYearOpen()` is given, with the choices before the change
 */
export const yearChoicesAfterToggle = (
	year: number,
	open: boolean,
	context: { choices: YearChoices; shownYear: number | undefined; newestYear: number | undefined }
): YearChoices => (isYearOpen(year, context) === open ? context.choices : { ...context.choices, [year]: open });

/**
 * Returns the choices after another entry was shown. The year of that entry is open, also when the user closed it
 * before. A year that the user opened stays open.
 *
 * @example
 * `yearChoicesAfterShown({ 2026: false, 2024: true }, 2026)` → `{ 2024: true }`
 *
 * `yearChoicesAfterShown({ 2026: false, 2024: true }, 2024)` → `{ 2026: false, 2024: true }`
 *
 * `yearChoicesAfterShown({ 2026: false }, undefined)` → `{ 2026: false }`, when no entry is shown
 *
 * @param shownYear The year of the entry that is shown now, if one is
 */
export const yearChoicesAfterShown = (choices: YearChoices, shownYear: number | undefined): YearChoices => {
	if (shownYear === undefined || choices[shownYear] !== false) return choices;
	const { [shownYear]: _closed, ...rest } = choices;
	return rest;
};

/**
 * What the side panel shows about a snapshot that the entry doesn't have: its title, the time its version was saved
 * in the CMS, its checksum and the files it links to. It has no `html`, so it is small enough to send to the browser
 * with every version.
 */
export type Details = {
	title?: string;
	version?: { id: string; time?: string };
	hash?: string;
	files: { url: string; name: string; id?: string; text: string }[];
};

/**
 * Picks what the side panel shows from a snapshot.
 *
 * @example
 * `detailsOf({ number: 39, title: 'Arbeidsavklaringspenger (AAP) - nav.no', version: { id: 'abbee0cd-…', time: '2026-11-03T15:07:37.045Z' }, hash: '1:d3f1…', html: '<main>…</main>', files: [], … })`
 * → `{ title: 'Arbeidsavklaringspenger (AAP) - nav.no', version: { id: 'abbee0cd-…', time: '2026-11-03T15:07:37.045Z' }, hash: '1:d3f1…', files: [] }`
 */
export const detailsOf = (snapshot: Snapshot): Details => ({
	...(snapshot.title ? { title: snapshot.title } : {}),
	...(snapshot.version ? { version: snapshot.version } : {}),
	...(snapshot.hash ? { hash: snapshot.hash } : {}),
	files: snapshot.files ?? [],
});
