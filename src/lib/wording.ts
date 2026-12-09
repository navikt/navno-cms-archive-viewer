// The sentences of the screens that show a page: its title, its history, the bar above the archived page, the place of
// a removal or a redirect, the side panel, the reference, and the export as PDF. A component places a sentence, and a
// function here puts it together, so that a text can be changed in one place, and has a test.
//
// The mockups draw one case of most sentences. The other cases were written after the drawn ones, and nobody has read
// them yet: section 4 of the plan of step 3 marks them as "not drawn".
import { dateTime, dayAndMonth, duration, longDate, longDateTime, monthAndYear, shortDate, sizeOf } from './format.ts';
import type { Change, Entry, PageSummary } from '@navikt/navno-archive-client';
import type { PdfFailure } from '@navikt/navno-archive-client/pdf';
import { type Details, redirectsToItself, shownDate } from './history.ts';
import { fileKind } from './labels.ts';
import { withoutScheme } from './links.ts';
import { pageNameOf } from './pageName.ts';

// Whether the page was checked after the entry was stored. The document of a page has the time of its newest snapshot
// as `checkedAt` until the ingester compares the page with the site again, so a check at the same time is no check.
const checkedAfter = (entry: Entry, checkedAt: string) =>
	entry.until === undefined && Date.parse(checkedAt) > Date.parse(entry.capturedAt);

// The URL that a redirect went to. Only called for a redirect that `redirectsToItself()` doesn't tell: the ingester
// stores a redirect without a `location` header as a redirect to the page itself, and no sentence writes that URL.
const targetOf = (entry: Entry) => entry.location ?? entry.url;

/**
 * Writes the tag next to the title of a page: what the page is on the site now.
 *
 * @example
 * `statusTag({ status: 'page', … })` → `'On the site now'`
 *
 * `statusTag({ status: 'gone', capturedAt: '2022-09-01T06:00:00.000Z', … })` → `'Removed 1 Sep 2022'`
 *
 * `statusTag({ status: 'redirect', capturedAt: '2025-02-03T08:00:00.000Z', … })` → `'Redirects since 3 Feb 2025'`
 */
export const statusTag = (page: Pick<PageSummary, 'status' | 'capturedAt'>): string => {
	if (page.status === 'gone') return `Removed ${shortDate(page.capturedAt)}`;
	if (page.status === 'redirect') return `Redirects since ${shortDate(page.capturedAt)}`;
	return 'On the site now';
};

/**
 * Writes a number of entries. The noun is "version" when every entry of the history is a page, and "entry" when the
 * history has a removal or a redirect, also for a year of it that has none.
 *
 * @example
 * `countOf(39, entries)` → `'39 versions'`, for a history of 39 pages
 *
 * `countOf(4, entries)` → `'4 entries'`, for a history with a removal
 *
 * @param count How many to write
 * @param entries The whole history of the page
 */
export const countOf = (count: number, entries: Entry[]): string => {
	const versions = entries.every((entry) => entry.status === 'page');
	if (versions) return count === 1 ? '1 version' : `${count} versions`;
	return count === 1 ? '1 entry' : `${count} entries`;
};

/**
 * Writes the month of the oldest entry, as the line under the title has it. Undefined for no entries.
 *
 * @example
 * `sinceOf(entries)` → `'since May 2021'`, when the oldest entry is from 10 May 2021
 *
 * @param entries The history of the page, the newest first
 */
export const sinceOf = (entries: Entry[]): string | undefined => {
	const oldest = entries.at(-1);
	return oldest && `since ${monthAndYear(oldest.capturedAt)}`;
};

/**
 * Writes the day of the oldest entry of a year, as the oldest year of the history has it. Undefined for no entries.
 *
 * @example
 * `firstOf(entriesOf2021)` → `'the first on 10 May'`
 *
 * @param entries The entries of one year, the newest first
 */
export const firstOf = (entries: Entry[]): string | undefined => {
	const oldest = entries.at(-1);
	return oldest && `the first on ${dayAndMonth(oldest.capturedAt)}`;
};

/**
 * Writes the count of a year in the history, and for the oldest year the day of its first entry.
 *
 * @example
 * `yearCount(entriesOf2021, entries, true)` → `'5 versions, the first on 10 May'`, for the oldest year of /aap
 *
 * `yearCount(entriesOf2026, entries, false)` → `'6 versions'`
 *
 * @param inYear The entries of the year, the newest first
 * @param entries The whole history of the page
 * @param oldest Whether the year is the oldest in the list
 */
export const yearCount = (inYear: Entry[], entries: Entry[], oldest: boolean): string => {
	const count = countOf(inYear.length, entries);
	const first = oldest ? firstOf(inYear) : undefined;
	return first === undefined ? count : `${count}, ${first}`;
};

// The label of each change whose label is the same for every entry
const HISTORY_LABELS: Record<Exclude<Change, 'republished' | 'redirected'>, string> = {
	first: 'The first version in the archive',
	edited: 'The page was edited',
	shared: 'Shared content changed',
	captured: 'The page changed',
	removed: 'Removed from nav.no',
};

/**
 * Writes what happened at an entry, as a row of the history has it.
 *
 * @example
 * `historyLabel({ change: 'edited', … })` → `'The page was edited'`
 *
 * `historyLabel({ change: 'republished', unchanged: true, … })` → `'Published again, without changes'`
 *
 * `historyLabel({ change: 'redirected', location: 'https://www.nav.no/hjelpemidler/nn', … })` → `'Redirects to www.nav.no/hjelpemidler/nn'`
 *
 * `historyLabel({ change: 'redirected', url: 'https://www.nav.no/runde', location: 'https://www.nav.no/runde', … })`
 * → `'Redirects, but not to another URL'`, for an older entry too, as the row of a redirect to another URL is always
 * "Redirects to …"
 */
export const historyLabel = (entry: Entry): string => {
	if (entry.change === 'republished') {
		return entry.unchanged ? 'Published again, without changes' : 'Published again, with changes';
	}
	if (entry.change === 'redirected') {
		return redirectsToItself(entry)
			? 'Redirects, but not to another URL'
			: `Redirects to ${withoutScheme(targetOf(entry))}`;
	}
	return HISTORY_LABELS[entry.change];
};

/**
 * Writes the note of a row of the history: how long the entry was in force, or that it still is.
 *
 * @example
 * `historyNote({ capturedAt: '2026-12-04T09:15:00.000Z', until: '2026-12-05T07:30:00.000Z', … })` → `'22 hours'`
 *
 * `historyNote({ status: 'page', … })`, the newest entry → `'still on the site'`
 *
 * `historyNote({ status: 'gone', … })`, the newest entry → `'still so'`
 */
export const historyNote = (entry: Entry): string => {
	if (entry.until !== undefined) return duration(entry.capturedAt, entry.until);
	return entry.status === 'page' ? 'still on the site' : 'still so';
};

/**
 * Writes the second line of the row of the entry that is shown: what happened, and then the note.
 *
 * @example
 * `shownLabel({ change: 'edited', status: 'page', … })`, the newest entry → `'The page was edited · still on the site'`
 */
export const shownLabel = (entry: Entry): string => `${historyLabel(entry)} · ${historyNote(entry)}`;

/**
 * Writes the heading of the bar above the archived page. It has the date that the screen shows the page on, and the
 * time of day too when an older entry is opened by its own link: a page can change twice in a day.
 *
 * @example
 * `headingOf(newest, { checkedAt: '2026-12-05T01:11:00.000Z', today: '2026-12-07' })` → `'The page as it was on 5 December 2026'`
 *
 * `headingOf(older, { checkedAt, today })` → `'The page as it was on 15 August 2026 at 07:00'`
 *
 * `headingOf(removal, { on: '2026-12-04', checkedAt, today })` → `'On 4 December 2026 this page was not on nav.no'`
 *
 * `headingOf(redirect, { checkedAt: '2025-02-03T08:00:00.000Z', today })` → `'On 3 February 2025 this URL sent visitors to another page'`
 *
 * `headingOf(redirectToItself, { checkedAt: '2024-05-01T09:00:00.000Z', today })`, where `redirectsToItself()` tells it
 * → `'On 1 May 2024 this URL answered with a redirect, but not to another URL'`
 */
export const headingOf = (
	entry: Entry,
	{ on, checkedAt, today }: { on?: string | undefined; checkedAt: string; today: string }
): string => {
	const when =
		on === undefined && entry.until !== undefined
			? longDateTime(entry.capturedAt)
			: longDate(shownDate(entry, { on, checkedAt, today }));
	if (entry.status === 'gone') return `On ${when} this page was not on nav.no`;
	if (redirectsToItself(entry)) return `On ${when} this URL answered with a redirect, but not to another URL`;
	if (entry.status === 'redirect') return `On ${when} this URL sent visitors to another page`;
	return `The page as it was on ${when}`;
};

/**
 * Writes the line under the heading of the bar: when the entry was in force, and what came after it.
 *
 * @example
 * `periodOf(newest, { checkedAt: '2026-12-05T01:11:00.000Z' })`
 * → `'In force from 3 November 2026 at 16:07. Still on the site: last checked 5 December 2026 at 02:11.'`
 *
 * `periodOf(removal, { newer, checkedAt })`, where `newer` is a page
 * → `'Removed on 4 December 2026 at 10:15. Published again on 5 December 2026 at 08:30.'`
 *
 * `periodOf(redirect, { checkedAt })`, the newest entry and not checked since → `'It has redirected since 3 February 2025 at 09:00.'`
 *
 * @param newer The entry after this one in time
 */
export const periodOf = (
	entry: Entry,
	{ newer, checkedAt }: { newer?: Entry | undefined; checkedAt: string }
): string => {
	const from = longDateTime(entry.capturedAt);
	const lastChecked = checkedAfter(entry, checkedAt) ? ` Last checked ${longDateTime(checkedAt)}.` : '';
	if (entry.status === 'gone') {
		if (!newer) return `Removed on ${from}.${lastChecked}`;
		const next = longDateTime(newer.capturedAt);
		return newer.status === 'redirect'
			? `Removed on ${from}. The URL started to redirect on ${next}.`
			: `Removed on ${from}. Published again on ${next}.`;
	}
	if (entry.status === 'redirect') {
		return entry.until === undefined
			? `It has redirected since ${from}.${lastChecked}`
			: `It redirected from ${from} to ${longDateTime(entry.until)}.`;
	}
	if (entry.until !== undefined) return `In force from ${from} to ${longDateTime(entry.until)}.`;
	return checkedAfter(entry, checkedAt)
		? `In force from ${from}. Still on the site: last checked ${longDateTime(checkedAt)}.`
		: `In force from ${from}. Still on the site.`;
};

/**
 * Writes the label of the first row of the Source tab.
 *
 * @example
 * `periodLabel({ status: 'page', … })` → `'In force'`
 *
 * `periodLabel({ status: 'gone', … })` → `'Not on the site'`
 *
 * `periodLabel({ status: 'redirect', … })` → `'Redirected'`
 */
export const periodLabel = (entry: Entry): string => {
	if (entry.status === 'gone') return 'Not on the site';
	if (entry.status === 'redirect') return 'Redirected';
	return 'In force';
};

/**
 * Writes the first row of the Source tab: when the entry was in force.
 *
 * @example
 * `periodFact(newest)` → `'From 3 Nov 2026, 16:07. Still on the site.'`
 *
 * `periodFact(removal)` → `'From 4 Dec 2026, 10:15 to 5 Dec 2026, 08:30'`
 *
 * `periodFact(redirect)`, the newest entry → `'From 3 Feb 2025, 09:00. Still so.'`
 */
export const periodFact = (entry: Entry): string => {
	const from = `From ${dateTime(entry.capturedAt)}`;
	if (entry.until !== undefined) return `${from} to ${dateTime(entry.until)}`;
	return entry.status === 'page' ? `${from}. Still on the site.` : `${from}. Still so.`;
};

/**
 * Writes the row "Last checked" of the Source tab. Undefined when the row is not shown: for an entry that is not the
 * newest, for a removal or a redirect, and when the page was not checked after the entry was stored.
 *
 * @example
 * `lastCheckedFact(newest, '2026-12-05T01:11:00.000Z')` → `'5 Dec 2026, 02:11, and found unchanged'`
 */
export const lastCheckedFact = (entry: Entry, checkedAt: string): string | undefined =>
	entry.status === 'page' && checkedAfter(entry, checkedAt) ? `${dateTime(checkedAt)}, and found unchanged` : undefined;

/** The message of the 404 for a version that the history lists and whose snapshot the archive did not return. */
export const NO_SNAPSHOT = 'The history lists this version, and the archive returned no snapshot for it.';

// The first half of the sentence for an entry that the ingester stored, by its cause
const CAUSES: Record<string, string> = {
	invalidation: 'The CMS reported a change',
	publish: 'The CMS reported a change',
	sweep: 'The nightly check found a change',
	manual: 'The page was checked by hand',
};

/**
 * Writes why an entry was stored, as the row "Why it was stored" of the Source tab has it.
 *
 * @example
 * `whyOf({ cause: 'replay', change: 'edited', … })` → `'The page was edited and published. Stored from the history of the CMS.'`
 *
 * `whyOf({ cause: 'invalidation', status: 'page', … })` → `'The CMS reported a change, and the archive fetched the page from nav.no.'`
 *
 * `whyOf({ cause: 'sweep', status: 'gone', … })` → `'The nightly check found a change, and nav.no answered “not found” for the URL.'`
 *
 * `whyOf({ cause: 'sweep', status: 'redirect', url: 'https://www.nav.no/runde', location: 'https://www.nav.no/runde', … })`
 * → `'The nightly check found a change, and the URL answered with a redirect that had no other URL.'`
 *
 * `whyOf({ cause: 'replay', change: 'redirected', url: 'https://www.nav.no/side', … })`, without a location
 * → `'The URL answered with a redirect that had no other URL. Stored from the history of the CMS.'`
 */
export const whyOf = (entry: Entry): string => {
	const toItself = redirectsToItself(entry);
	if (entry.cause === 'replay') {
		if (toItself) return 'The URL answered with a redirect that had no other URL. Stored from the history of the CMS.';
		const what = {
			first: 'The page was edited and published.',
			edited: 'The page was edited and published.',
			captured: 'The page was edited and published.',
			shared: 'Shared content on the page was changed.',
			republished: 'The page was published again.',
			removed: 'The page was unpublished in the CMS.',
			redirected: 'The URL redirected to another page.',
		}[entry.change];
		return `${what} Stored from the history of the CMS.`;
	}
	// A cause that the viewer doesn't know is written as a check that found a change
	const cause = CAUSES[entry.cause] ?? 'The page was checked';
	if (entry.status === 'gone') return `${cause}, and nav.no answered “not found” for the URL.`;
	if (toItself) return `${cause}, and the URL answered with a redirect that had no other URL.`;
	if (entry.status === 'redirect') return `${cause}, and the URL redirected to another page.`;
	return `${cause}, and the archive fetched the page from nav.no.`;
};

/**
 * Writes the time that the version of an entry was saved in the CMS, under the id of the version. Undefined when the
 * archive doesn't have the time.
 *
 * @example
 * `savedFact({ version: { id: 'abbee0cd-…', time: '2026-11-03T15:07:37.045Z' }, files: [] })` → `'Saved 3 Nov 2026, 16:07'`
 */
export const savedFact = (details?: Details): string | undefined => {
	const time = details?.version?.time;
	return time === undefined ? undefined : `Saved ${dateTime(time)}`;
};

/** The row "Version in the CMS" of a version that the ingester fetched from nav.no. */
export const NO_VERSION = 'Not recorded. A page that is fetched from nav.no does not have the id of its version.';

/**
 * Writes the note under the rows of the Source tab. Undefined for a version from the CMS, which has no note.
 *
 * @example
 * `sourceNote({ status: 'page', … })`, without a version in the CMS
 * → `'The three reasons a version is stored: the CMS reported a change, the nightly check found a change, or the version was in the history of the CMS.'`
 *
 * `sourceNote({ status: 'gone', … })` → `'An entry for a removal or a redirect has no content, so it has no checksum and no version in the CMS.'`
 */
export const sourceNote = (entry: Entry): string | undefined => {
	if (entry.status !== 'page') {
		return 'An entry for a removal or a redirect has no content, so it has no checksum and no version in the CMS.';
	}
	if (entry.version) return undefined;
	return 'The three reasons a version is stored: the CMS reported a change, the nightly check found a change, or the version was in the history of the CMS.';
};

/**
 * Writes the paragraph in the place of the archived page for a removal.
 *
 * @param pages The nearest version before the removal and after it, as `pagesAround()` returns them
 *
 * @example
 * `notFoundText(removal, { before, after })`, for a removal that lasted 22 hours
 * → `'For 22 hours the URL answered “not found”. The archive has the page as it was before it was removed, and as it was when it was published again.'`
 *
 * `notFoundText(newestRemoval, { before })` → `'The URL has answered “not found” since then. The archive has the page as it was before it was removed.'`
 */
export const notFoundText = (entry: Entry, { before, after }: { before?: Entry; after?: Entry }): string => {
	const howLong =
		entry.until === undefined
			? 'The URL has answered “not found” since then.'
			: `For ${duration(entry.capturedAt, entry.until)} the URL answered “not found”.`;
	if (before && after) {
		return `${howLong} The archive has the page as it was before it was removed, and as it was when it was published again.`;
	}
	if (before) return `${howLong} The archive has the page as it was before it was removed.`;
	if (after) return `${howLong} The archive has the page as it was when it was published again.`;
	return howLong;
};

/**
 * Writes the second line of a link to a version on screen 5: when the version was in force.
 *
 * @example
 * `inForceShort({ capturedAt: '2021-06-03T14:01:31.000Z', until: '2026-12-04T09:15:00.000Z', … })` → `'In force 3 Jun 2021 – 4 Dec 2026'`
 *
 * `inForceShort({ capturedAt: '2026-12-05T07:30:00.000Z', … })`, the newest entry → `'In force since 5 Dec 2026'`
 */
export const inForceShort = (entry: Entry): string =>
	entry.until === undefined
		? `In force since ${shortDate(entry.capturedAt)}`
		: `In force ${shortDate(entry.capturedAt)} – ${shortDate(entry.until)}`;

/**
 * Writes the heading in the place of the archived page for a redirect. The URL it went to follows it.
 *
 * @example
 * `redirectHeading(newest)` → `'The URL redirects to'`
 *
 * `redirectHeading(older)` → `'The URL redirected to'`
 */
export const redirectHeading = (entry: Entry): string =>
	entry.until === undefined ? 'The URL redirects to' : 'The URL redirected to';

/**
 * Writes the paragraph in the place of the archived page for a redirect.
 *
 * @param inArchive Whether the archive has the page that the URL redirected to
 * @param date The date that the screen shows, as `yyyy-mm-dd`
 *
 * @example
 * `redirectText(true, '2026-12-05')` → `'The page that visitors were sent to has a history of its own in the archive.'`
 *
 * `redirectText(false, '2026-12-05')` → `'The archive has no page that had that URL on 5 December 2026.'`
 */
export const redirectText = (inArchive: boolean, date: string): string =>
	inArchive
		? 'The page that visitors were sent to has a history of its own in the archive.'
		: `The archive has no page that had that URL on ${longDate(date)}.`;

/**
 * Writes the heading in the place of the archived page for a redirect to the URL of the page itself, which
 * `redirectsToItself()` tells. No URL follows it.
 *
 * @example
 * `selfRedirectHeading(newest)` → `'Redirects, but not to another URL'`
 *
 * `selfRedirectHeading(older)` → `'Redirected, but not to another URL'`
 */
export const selfRedirectHeading = (entry: Entry): string =>
	entry.until === undefined ? 'Redirects, but not to another URL' : 'Redirected, but not to another URL';

/** The paragraph in the place of the archived page for a redirect to the URL of the page itself. */
export const SELF_REDIRECT_TEXT =
	'The site answered with a redirect that had no other URL than this one, so there is no other page to open.';

/**
 * Writes the dark link of a redirect, to the page that the URL redirected to.
 *
 * @example
 * `openTargetText('2026-12-05')` → `'Open that page as it was on 5 December 2026'`
 */
export const openTargetText = (date: string): string => `Open that page as it was on ${longDate(date)}`;

/**
 * Writes the kind and the size of a file that the archive has, as the second line of a row of the Files tab.
 *
 * @example
 * `fileFacts({ name: 'tall.pdf', size: 48213 })` → `'PDF · 48 kB'`
 */
export const fileFacts = ({ name, size }: { name: string; size: number }): string =>
	`${fileKind(name)} · ${sizeOf(size)}`;

/**
 * Writes why a PDF that is opened in the Files tab has no preview: it is larger than `MAX_PREVIEW_BYTES`.
 *
 * @example
 * `tooLargeToPreview(31_200_000)` → `'Too large to preview here (31.2 MB). Download it to open it.'`
 */
export const tooLargeToPreview = (size: number): string =>
	`Too large to preview here (${sizeOf(size)}). Download it to open it.`;

/**
 * Writes the title of the frame that previews a file, which a screen reader reads for the frame.
 *
 * @example
 * `previewTitle('201908-mottakere.pdf (pdf)')` → `'Preview of 201908-mottakere.pdf (pdf)'`
 */
export const previewTitle = (title: string): string => `Preview of ${title}`;

/**
 * Writes the first line of the Linked from tab.
 *
 * @example
 * `linkedIntro(2, '2026-11-27')` → `'Pages that linked to this page on 27 November 2026.'`
 *
 * `linkedIntro(0, '2026-11-27')` → `'No page in the archive linked to this page on 27 November 2026.'`
 */
export const linkedIntro = (count: number, date: string): string =>
	count === 0
		? `No page in the archive linked to this page on ${longDate(date)}.`
		: `Pages that linked to this page on ${longDate(date)}.`;

/**
 * Writes the line after the list of the Linked from tab when the list has only some of the pages. Undefined when it
 * has them all.
 *
 * @example
 * `linkedShownOf(100, 312)` → `'The first 100 of 312 pages are shown.'`
 *
 * `linkedShownOf(12, 12)` → `undefined`
 */
export const linkedShownOf = (shown: number, count: number): string | undefined =>
	shown < count ? `The first ${shown} of ${count} pages are shown.` : undefined;

/**
 * Writes since when a page has linked to the page that is shown.
 *
 * @example
 * `linkedSince({ since: '2021-05-10T11:03:55.468Z', unbroken: true })` → `'Has linked here since 10 May 2021'`
 *
 * `linkedSince({ since: '2020-08-14T12:19:09.859Z', unbroken: false })` → `'Has linked here, with breaks, since 14 Aug 2020'`
 */
export const linkedSince = ({ since, unbroken }: { since: string; unbroken: boolean }): string =>
	unbroken ? `Has linked here since ${shortDate(since)}` : `Has linked here, with breaks, since ${shortDate(since)}`;

// The sentence of the reference for the period of an entry
const referencePeriod = (entry: Entry, checkedAt: string): string => {
	const from = longDateTime(entry.capturedAt);
	const until = entry.until === undefined ? undefined : longDateTime(entry.until);
	const checked = checkedAfter(entry, checkedAt);
	if (entry.status === 'page') {
		if (until !== undefined) return `In force from ${from} to ${until} (Norwegian time).`;
		return checked
			? `In force from ${from} (Norwegian time). Still on the site when it was last checked, ${longDateTime(checkedAt)}.`
			: `In force from ${from} (Norwegian time). Still on the site.`;
	}
	const stillSo = checked ? ` Still so when it was last checked, ${longDateTime(checkedAt)}.` : '';
	if (entry.status === 'gone') {
		return until === undefined
			? `Not on nav.no from ${from} (Norwegian time).${stillSo}`
			: `Not on nav.no from ${from} to ${until} (Norwegian time).`;
	}
	// A redirect to the URL of the page itself has no other URL to write
	const to = redirectsToItself(entry) ? ', but not to another URL,' : ` to ${targetOf(entry)}`;
	return until === undefined
		? `Has redirected${to} since ${from} (Norwegian time).${stillSo}`
		: `Redirected${to} from ${from} to ${until} (Norwegian time).`;
};

// The sentence of the reference for why an entry was stored. A cause that the viewer doesn't know has none.
const REFERENCE_CAUSES: Record<string, string> = {
	replay: 'Stored from the history of the CMS.',
	invalidation: 'Stored when the CMS reported a change.',
	publish: 'Stored when the CMS reported a change.',
	sweep: 'Stored by the nightly check.',
	manual: 'Stored by hand.',
};

/**
 * Writes the reference of an entry: plain text, to paste into a case or an e-mail, with the lasting link to the
 * entry.
 *
 * @param reference.name The title that the version had, or the title of the page for a removal or a redirect. The
 *   name of the site at its end is left out.
 * @param reference.hash The checksum of the version. It is written only for a page.
 * @param reference.checkedAt When the page was last checked
 * @param reference.link The URL of the entry in the viewer, with the origin
 *
 * @example
 * ```ts
 * referenceOf({ name: 'Arbeidsavklaringspenger (AAP) - nav.no', entry, hash: '1:d3f1…', checkedAt: '2026-12-05T01:11:00.000Z', link: 'https://cms-arkiv.example/page/baf59cae-…:no/2026-11-03T15:07:37Z' });
 * // Arbeidsavklaringspenger (AAP)
 * // https://www.nav.no/aap
 * //
 * // In force from 3 November 2026 at 16:07 (Norwegian time). Still on the site when it was last checked, 5 December 2026 at 02:11.
 * //
 * // Archived version:
 * // https://cms-arkiv.example/page/baf59cae-…:no/2026-11-03T15:07:37Z
 * //
 * // Stored from the history of the CMS.
 * // Checksum of the content:
 * // 1:d3f1…
 * ```
 *
 * For a redirect to the URL of the page itself, the third line is
 * `'Has redirected, but not to another URL, since 1 May 2024 at 11:00 (Norwegian time).'`
 */
export const referenceOf = ({
	name,
	entry,
	hash,
	checkedAt,
	link,
}: {
	name: string;
	entry: Entry;
	hash?: string | undefined;
	checkedAt: string;
	link: string;
}): string => {
	const lines = [
		pageNameOf(name),
		entry.url,
		'',
		referencePeriod(entry, checkedAt),
		'',
		entry.status === 'page' ? 'Archived version:' : 'Archived entry:',
		link,
	];
	const cause = REFERENCE_CAUSES[entry.cause];
	const checksum = entry.status === 'page' && hash !== undefined ? ['Checksum of the content:', hash] : [];
	if (cause !== undefined || checksum.length > 0) lines.push('', ...(cause === undefined ? [] : [cause]), ...checksum);
	return lines.join('\n');
};

/**
 * Writes the note under the text of the reference.
 *
 * @example
 * `referenceNote(true)` → `'Plain text, to paste into a case or an e-mail. The link opens this version again, also after the page has changed.'`
 *
 * `referenceNote(false)` → `'Plain text, to paste into a case or an e-mail. The link opens this entry again, also after the page has changed.'`
 *
 * @param isVersion Whether the entry is a version, and not a removal or a redirect
 */
export const referenceNote = (isVersion: boolean): string =>
	`Plain text, to paste into a case or an e-mail. The link opens this ${isVersion ? 'version' : 'entry'} again, also after the page has changed.`;

/**
 * Writes the title of the browser tab for a screen: its own title and the name of the app.
 *
 * @example
 * `tabTitle('Not in the archive')` → `'Not in the archive · CMS archive'`
 */
export const tabTitle = (title: string): string => `${title} · CMS archive`;

/**
 * Writes the title of the browser tab for an entry of a page: the name of the page and the time of the entry.
 *
 * @example
 * `entryTabTitle('Arbeidsavklaringspenger (AAP)', '2026-11-03T15:07:37.045Z')` → `'Arbeidsavklaringspenger (AAP), 3 Nov 2026, 16:07 · CMS archive'`
 *
 * @param name The name of the page, without the name of the site
 * @param capturedAt The time of the entry
 */
export const entryTabTitle = (name: string, capturedAt: string): string => tabTitle(`${name}, ${dateTime(capturedAt)}`);

/**
 * Writes the title of the message that is shown in the place of an entry that could not be loaded.
 *
 * @example
 * `entryProblemTitle(404)` → `'Not in the archive'`
 *
 * `entryProblemTitle(502)` → `'The version could not be read'`
 *
 * @param status The HTTP status of the error
 */
export const entryProblemTitle = (status: number): string =>
	status === 404 ? 'Not in the archive' : 'The version could not be read';

/**
 * The fixed texts of the export as PDF: the button in the title row, the dialog of screen 7, and what the route
 * `/export/<key>/<number>` answers when it makes no PDF. They are here, and not in the components, because the route
 * and the button write the same sentences, and every text of the screen is then in one file.
 */
export const EXPORT_TEXT = {
	/** The button in the title row, and the heading of the dialog */
	button: 'Export as PDF',
	/** Why the button is off for a removal or a redirect */
	offForEntry: 'A removal or a redirect has no page to export.',
	/** Why the button is off without `PDF_GENERATOR_URL`, and what the route answers then, with 503 */
	notSetUp: 'PDF export is not set up in this copy of the viewer.',
	/** What the route answers with 404 */
	noPage: 'The archive has no page in this version to export.',
	/** The label of the button that closes the dialog */
	close: 'Close',
	/** The heading of the box with the version */
	thisVersion: 'This version',
	/** The heading of the list of what the PDF has */
	listHeading: 'The PDF has',
	/** The list of what the PDF has */
	list: [
		'all the text, with every section that can be opened shown open',
		'a first line with the title, the URL, the period it was in force and the checksum',
		'a marked place where the page had an image or a video',
	],
	/** The label of the check box */
	pdfa: 'Make it PDF/A, the format for long-term storage',
	/** The words before the name of the file */
	fileName: 'The file will be named',
	/** The link that closes the dialog */
	cancel: 'Cancel',
	/** The button that sends the form */
	submit: 'Export PDF',
	/** The status line while the PDF is made */
	making: 'Making the PDF. It can take up to half a minute.',
	/** The status line when the viewer itself did not answer */
	unreachable: 'The viewer could not be reached. Check the connection, and try again.',
} as const;

/**
 * Writes the note in the box "This version" of the dialog: when the version was in force.
 *
 * @example
 * `exportNote({ capturedAt: '2026-11-03T15:07:37.045Z', … })`, the newest entry → `'In force from 3 November 2026 at 16:07, and still on the site'`
 *
 * `exportNote({ capturedAt: '2026-08-15T05:00:00.000Z', until: '2026-11-03T15:07:37.045Z', … })`
 * → `'In force from 15 August 2026 at 07:00 to 3 November 2026 at 16:07'`
 *
 * @param entry A version: the dialog is shown for a page only
 */
export const exportNote = (entry: Entry): string => {
	const from = `In force from ${longDateTime(entry.capturedAt)}`;
	return entry.until === undefined ? `${from}, and still on the site` : `${from} to ${longDateTime(entry.until)}`;
};

/**
 * Writes the first line of the PDF of a version: its title, its URL, the period it was in force, as the reference has
 * it, and its checksum. A part that the archive doesn't have is left out with its ` · `.
 *
 * @param line.name The title of the version. The name of the site at its end is left out.
 * @param line.hash The checksum of the version
 * @param line.checkedAt When the page was last checked
 *
 * @example
 * ```ts
 * exportLine({ name: 'Arbeidsavklaringspenger (AAP) - nav.no', entry, hash: '1:650cff7c…', checkedAt: '2026-12-05T01:11:00.000Z' });
 * // 'Arbeidsavklaringspenger (AAP) · https://www.nav.no/aap · In force from 3 November 2026 at 16:07 (Norwegian time). Still on the site when it was last checked, 5 December 2026 at 02:11. · Checksum of the content: 1:650cff7c…'
 * ```
 */
export const exportLine = ({
	name,
	entry,
	hash,
	checkedAt,
}: {
	name: string;
	entry: Entry;
	hash?: string | undefined;
	checkedAt: string;
}): string =>
	[
		pageNameOf(name),
		entry.url,
		referencePeriod(entry, checkedAt),
		hash === undefined ? '' : `Checksum of the content: ${hash}`,
	]
		.filter((part) => part !== '')
		.join(' · ');

/**
 * Writes the status line of the dialog when the PDF is made.
 *
 * @example
 * `exportMade('aap_2026-11-03_1607.pdf')` → `'The PDF is made. Your browser saves it as aap_2026-11-03_1607.pdf.'`
 */
export const exportMade = (name: string): string => `The PDF is made. Your browser saves it as ${name}.`;

// Writes a number of milliseconds as the sentence of a timeout has it: in seconds, or in milliseconds when it is not
// whole seconds, as in the tests.
//
// `waitOf(45_000)` → `'45 seconds'`. `waitOf(50)` → `'50 milliseconds'`
const waitOf = (milliseconds: number) =>
	milliseconds % 1000 === 0 ? `${milliseconds / 1000} seconds` : `${milliseconds} milliseconds`;

/**
 * Writes what the route `/export/<key>/<number>` answers when the PDF app gives no PDF.
 *
 * @param reason Why the PDF app gave no PDF, as `PdfError` has it
 * @param timeout The milliseconds that a request to the PDF app is given up after
 *
 * @example
 * `exportFailed('answered', 45_000)` → `'The PDF could not be made: the PDF service answered with an error. Try again in a minute.'`
 *
 * `exportFailed('unreachable', 45_000)` → `'The PDF could not be made: the PDF service did not answer. Try again in a minute.'`
 *
 * `exportFailed('timeout', 45_000)` → `'The PDF could not be made in 45 seconds. Try again in a minute.'`
 */
export const exportFailed = (reason: PdfFailure, timeout: number): string => {
	if (reason === 'timeout') return `The PDF could not be made in ${waitOf(timeout)}. Try again in a minute.`;
	return reason === 'answered'
		? 'The PDF could not be made: the PDF service answered with an error. Try again in a minute.'
		: 'The PDF could not be made: the PDF service did not answer. Try again in a minute.';
};
