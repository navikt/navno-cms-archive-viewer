// The sentences of the screens that find a page: the start page, the hits of a search, and the answers of "Open a
// historical page", and the first part of the breadcrumb of a page. A component places a sentence, and a function
// here puts it together, so that a text can be changed in one place, and has a test.
//
// The mockups draw one case of most sentences. The other cases were written after the drawn ones, and nobody has read
// them yet: section 3 of the plan of step 4 marks them as "not drawn".
import {
	timeInUrl,
	parseSearchText,
	urlPrefixOf,
	type Coverage,
	type UrlAnswer,
	type SearchHit,
	type SearchQuery,
} from '@navikt/navno-archive-client';
import { dateInNorway, fieldDate, longDate, longDateTime, monthAndYear, shortDate } from './format.ts';
import { languageLabel, typeLabel } from './labels.ts';
import { OLD_ARCHIVE_URL, pageHref, withoutScheme } from './links.ts';
import { pageNameOf } from './pageName.ts';
import { endsBeforeStart, type NotDates } from './searchUrl.ts';

/** A run of the text of an answer: plain, or a URL in the monospaced font. */
export type Run = { text: string; mono?: true };

/** A link under an answer. `dark` is the dark button, and `external` a link to a site outside the viewer. */
export type Action = { label: string; href: string; dark?: true; external?: true };

/** An answer of "Open a historical page" in words. The box is grey for `plain` and blue for `info`. */
export type AnswerText = { tone: 'plain' | 'info'; heading: string; body: Run[]; actions: Action[] };

// The space between the groups of three digits of a number from 1000, which keeps the number on one line: U+00A0.
// Made from its number, because an editor shows the character itself as a space.
const NO_BREAK_SPACE = String.fromCodePoint(0xa0);

// Writes a whole number with a no-break space between each group of three digits, from 1000.
//
// `numberText(16000)` → `'16 000'`, with a no-break space
//
// `numberText(999)` → `'999'`
const numberText = (count: number): string => String(count).replace(/\B(?=(\d{3})+$)/gu, NO_BREAK_SPACE);

// Writes a date in Norway at a time in full.
//
// `longDayOf('2021-05-10T11:03:55.468Z')` → `'10 May 2021'`
const longDayOf = (time: string): string => longDate(dateInNorway(Date.parse(time)));

// What the words of a search are, as the start of the sentence of `matchCount()`. Undefined for a search without a
// word or a phrase that is searched for: `parseSearchText()` leaves out a text without a letter or a digit.
//
// `subjectOf('"rett til"')` → `'The phrase is'`
//
// `subjectOf('ikke-vestlige')` → `'The words are'`, because the search has two words
const subjectOf = (text: string): string | undefined => {
	const { words, phrases } = parseSearchText(text);
	if (words.length + phrases.length === 0) return undefined;
	if (words.length + phrases.length > 1) return 'The words are';
	return words.length === 1 ? 'The word is' : 'The phrase is';
};

// Whether a search has a filter on the versions: a period, a type, a language, or a start of the URL that
// `urlPrefixOf()` has a filter for. The status is of the page today, and not of a version.
//
// `filtersVersions({ text: '', from: '2026-11-10' })` → `true`
//
// `filtersVersions({ text: '', urlPrefix: 'www.nav.no/', statuses: ['gone'] })` → `false`
//
// It has no origin of the archive, because it also runs in the browser, and needs none: every search that reaches it
// was read by the load function of `/search` with `searchOf()` and the origin, which left out a start of the URL that
// is the whole site on that origin. A start of the URL that is a filter on that origin is a filter on nav.no too.
const filtersVersions = (query: SearchQuery): boolean =>
	query.from !== undefined ||
	query.to !== undefined ||
	(query.types ?? []).length > 0 ||
	(query.languages ?? []).length > 0 ||
	(query.urlPrefix !== undefined && urlPrefixOf(query.urlPrefix) !== undefined);

// Whether a search has a filter: a filter on the versions, or one or two of the three statuses. None and all three are
// the same search.
//
// `hasFilter({ text: 'aap', statuses: ['page'] })` → `true`
//
// `hasFilter({ text: 'aap', statuses: ['page', 'gone', 'redirect'] })` → `false`
const hasFilter = (query: SearchQuery): boolean => {
	const statuses = new Set(query.statuses ?? []).size;
	return filtersVersions(query) || (statuses > 0 && statuses < 3);
};

/**
 * Writes what the archive covers, after "CMS archive" in the top bar of the start page. Undefined for an archive
 * without snapshots.
 *
 * @example
 * `coverageCrumb({ from: '2019-12-01T19:46:03.057Z', checkedSince: '2026-12-05T01:11:00.000Z' })` → `'nav.no, December 2019 until today'`
 *
 * `coverageCrumb({})` → `undefined`
 */
export const coverageCrumb = (coverage: Coverage): string | undefined =>
	coverage.from === undefined ? undefined : `nav.no, ${monthAndYear(coverage.from)} until today`;

/**
 * Writes the line under the cards of the start page: what the archive covers, and when the whole site was last
 * checked.
 *
 * @example
 * `coverageLine({ from: '2019-12-01T19:46:03.057Z', checkedSince: '2026-12-05T01:11:00.000Z' })`
 * → `'The archive has nav.no from December 2019 until today. The whole site was last checked on 5 December 2026 at 02:11.'`
 *
 * `coverageLine({ from: '2019-12-01T19:46:03.057Z' })` → `'The archive has nav.no from December 2019 until today.'`
 *
 * `coverageLine({})` → `'The archive has no pages yet.'`
 */
export const coverageLine = (coverage: Coverage): string => {
	if (coverage.from === undefined) return 'The archive has no pages yet.';
	const from = `The archive has nav.no from ${monthAndYear(coverage.from)} until today.`;
	return coverage.checkedSince === undefined
		? from
		: `${from} The whole site was last checked on ${longDateTime(coverage.checkedSince)}.`;
};

/**
 * Writes the name of a search, as the breadcrumb of a page and the title of the tab of screen 2 have it. A search
 * without a word or a phrase is "Search": the search reads a text without a letter or a digit as no words, and the
 * heading of its hits says so.
 *
 * @example
 * `searchLabel('arbeidsevne')` → `'Search: “arbeidsevne”'`
 *
 * `searchLabel('')` → `'Search'`, and the same for `'---'`
 */
export const searchLabel = (text: string): string =>
	subjectOf(text) === undefined ? 'Search' : `Search: “${text.trim()}”`;

/**
 * Writes the heading of screen 2: how many pages the search found. A count from 1000 has a no-break space between the
 * groups of digits.
 *
 * @example
 * `resultsHeading(38, { text: 'arbeidsevne' })` → `'38 pages have “arbeidsevne” in at least one version'`
 *
 * `resultsHeading(2, { text: 'arbeidsevne', from: '2026-11-10', to: '2026-11-20' })`
 * → `'2 pages have “arbeidsevne” in at least one version, with these filters'`
 *
 * `resultsHeading(205, { text: '' })` → `'The archive has 205 pages'`
 *
 * `resultsHeading(1, { text: '', statuses: ['gone'] })` → `'1 page passes these filters'`
 *
 * @param count How many pages the search found: `matchingPages` of `search()`
 */
export const resultsHeading = (count: number, query: SearchQuery): string => {
	const filtered = hasFilter(query);
	if (subjectOf(query.text) === undefined) {
		if (filtered) {
			if (count === 0) return 'No page passes these filters';
			return count === 1 ? '1 page passes these filters' : `${numberText(count)} pages pass these filters`;
		}
		if (count === 0) return 'The archive has no pages';
		return count === 1 ? 'The archive has 1 page' : `The archive has ${numberText(count)} pages`;
	}
	const text = `“${query.text.trim()}”`;
	const found =
		count === 0
			? `No page has ${text} in any version`
			: `${count === 1 ? '1 page has' : `${numberText(count)} pages have`} ${text} in at least one version`;
	return filtered ? `${found}, with these filters` : found;
};

/**
 * Writes which hits of a search the page of hits shows.
 *
 * @example
 * `hitsRange({ first: 1, shown: 10, total: 38 })` → `'Hits 1–10 of 38'`
 *
 * `hitsRange({ first: 11, shown: 2, total: 12 })` → `'Hits 11–12 of 12'`
 *
 * `hitsRange({ first: 11, shown: 1, total: 11 })` → `'Hit 11 of 11'`
 *
 * @param range.first The number of the first hit on the page, from 1
 * @param range.shown How many hits the page has
 * @param range.total How many pages the search found
 */
export const hitsRange = ({ first, shown, total }: { first: number; shown: number; total: number }): string =>
	shown === 1
		? `Hit ${numberText(first)} of ${numberText(total)}`
		: `Hits ${numberText(first)}–${numberText(first + shown - 1)} of ${numberText(total)}`;

/**
 * Writes the note under the paging when the search found more pages than can be shown. Undefined when every hit can
 * be shown.
 *
 * @example
 * `hitsNote(16000, 10000)` → `'Only the first 10 000 hits of a search can be shown. Add a word or a filter to see the rest.'`, with a no-break space in 10 000
 *
 * `hitsNote(38, 40)` → `undefined`
 *
 * @param total How many pages the search found
 * @param reachable How many hits the pages of hits can show
 */
export const hitsNote = (total: number, reachable: number): string | undefined =>
	total > reachable
		? `Only the first ${numberText(reachable)} hits of a search can be shown. Add a word or a filter to see the rest.`
		: undefined;

/**
 * Writes the URL of a hit, without its scheme. For a page that redirects to another URL now, it is the URL that
 * redirects, an arrow, and the URL it redirects to.
 *
 * @example
 * `hitUrl({ url: 'https://www.nav.no/aap', today: { status: 'page', … }, … })` → `'www.nav.no/aap'`
 *
 * `hitUrl({ url: 'https://www.nav.no/gammel', today: { status: 'redirect', lastSeenUrl: 'https://www.nav.no/gammel', location: 'https://www.nav.no/ny', … }, … })`
 * → `'www.nav.no/gammel → www.nav.no/ny'`
 */
export const hitUrl = (hit: SearchHit): string => {
	const today = hit.today;
	// A redirect without a location, or to the URL itself, has no other URL to write, as `redirectsToItself()` tells
	if (today?.status !== 'redirect' || today.location === undefined || today.location === today.lastSeenUrl) {
		return withoutScheme(hit.url);
	}
	return `${withoutScheme(today.lastSeenUrl)} → ${withoutScheme(today.location)}`;
};

/**
 * Writes the type of content and the language of a hit, with " · " between them. Undefined when it has neither.
 *
 * @example
 * `kindOf('no.nav.navno:content-page-with-sidemenus', 'no')` → `'Product page · Bokmål'`
 *
 * `kindOf(undefined, 'nn')` → `'Nynorsk'`
 *
 * `kindOf()` → `undefined`
 */
export const kindOf = (type?: string, lang?: string): string | undefined => {
	const parts = [typeLabel(type), languageLabel(lang)].filter((part) => part !== undefined);
	return parts.length === 0 ? undefined : parts.join(' · ');
};

/**
 * Writes which version of the page the excerpt of a hit is from, and when it was in force.
 *
 * @example
 * `hitSource({ version: { number: 39, capturedAt: '2026-11-03T15:07:37.045Z' }, today: { status: 'page', number: 39, … }, … })`
 * → `'From the version that is on the site now, in force since 3 Nov 2026.'`
 *
 * `hitSource({ version: { number: 3, capturedAt: '2025-05-12T08:00:00.000Z', until: '2025-09-01T06:00:00.000Z' }, today: { status: 'gone', number: 4, … }, … })`
 * → `'From the last version before the page was removed, in force 12 May 2025 – 1 Sep 2025.'`
 *
 * `hitSource({ version: { number: 30, capturedAt: '2026-07-01T08:00:00.000Z', until: '2026-08-15T08:00:00.000Z' }, today: { status: 'page', number: 39, … }, … })`
 * → `'From an earlier version, in force 1 Jul 2026 – 15 Aug 2026.'`
 */
export const hitSource = (hit: SearchHit): string => {
	const { version, today } = hit;
	const from = shortDate(version.capturedAt);
	if (version.until === undefined) {
		return today?.status === 'page'
			? `From the version that is on the site now, in force since ${from}.`
			: `From a version in force since ${from}.`;
	}
	const period = `in force ${from} – ${shortDate(version.until)}`;
	// The snapshot after the version is the newest one, and is the removal or the redirect of today
	const lastBefore = today !== undefined && version.number === today.number - 1;
	if (lastBefore && today.status === 'gone') return `From the last version before the page was removed, ${period}.`;
	if (lastBefore && today.status === 'redirect') return `From the last version before the redirect, ${period}.`;
	return `From an earlier version, ${period}.`;
};

/**
 * Writes how many versions of the page of a hit match the search. N is `hit.matchingVersions`, and M is the number of
 * the newest snapshot of the page, which is how many it has, with its removals and redirects. The day of the first
 * version that matches is written when more than one does. With a filter on the versions, N counts the versions that
 * have the words and pass the filter, so the sentence says that they match the search. Undefined for a search without
 * words and without such a filter, and for a page without a document.
 *
 * @example
 * `matchCount({ matchingVersions: 448, firstMatchAt: '2021-06-21T10:00:00.000Z', today: { number: 465, … }, … }, { text: 'arbeidsevne' })`
 * → `'The word is in 448 of the page's 465 versions, first on 21 Jun 2021.'`
 *
 * `matchCount({ matchingVersions: 2, firstMatchAt: '2020-08-14T12:19:09.859Z', today: { number: 2, … }, … }, { text: 'arbeidsevne' })`
 * → `'The word is in both of the page's 2 versions, first on 14 Aug 2020.'`
 *
 * `matchCount({ matchingVersions: 1, today: { number: 39, … }, … }, { text: 'arbeidsevne', from: '2026-11-10', to: '2026-11-20' })`
 * → `'1 of the page's 39 versions matches the search.'`
 *
 * `matchCount(hit, { text: '' })` → `undefined`
 */
export const matchCount = (hit: SearchHit, query: SearchQuery): string | undefined => {
	const subject = subjectOf(query.text);
	const filtered = filtersVersions(query);
	if (hit.today === undefined || (subject === undefined && !filtered)) return undefined;
	const matching = hit.matchingVersions;
	const all = hit.today.number;
	const first = matching > 1 ? `, first on ${shortDate(hit.firstMatchAt)}` : '';
	if (filtered) {
		if (all === 1) return "The page's only version matches the search.";
		if (matching === all) {
			return all === 2
				? `Both of the page's 2 versions match the search${first}.`
				: `All of the page's ${numberText(all)} versions match the search${first}.`;
		}
		const verb = matching === 1 ? 'matches' : 'match';
		return `${numberText(matching)} of the page's ${numberText(all)} versions ${verb} the search${first}.`;
	}
	if (all === 1) return `${subject} in the page's only version.`;
	if (matching === all) {
		return all === 2
			? `${subject} in both of the page's 2 versions${first}.`
			: `${subject} in all of the page's ${numberText(all)} versions${first}.`;
	}
	return `${subject} in ${numberText(matching)} of the page's ${numberText(all)} versions${first}.`;
};

/**
 * Returns the URL that the title of a hit links to: the version that its excerpt is from, by its time with the
 * decimals, and the search that it was found by. A time in whole seconds would open the newer of two entries from the
 * same second.
 *
 * @example
 * `hitHref({ key: 'baf59cae-6de9-48fb-b8fb-4d873a275112:no', version: { number: 38, capturedAt: '2026-11-03T15:07:37.045Z' }, … }, 'q=arbeidsevne&from=2026-11-10&to=2026-11-20')`
 * → `'/page/baf59cae-6de9-48fb-b8fb-4d873a275112:no/2026-11-03T15:07:37.045Z?search=q%3Darbeidsevne%26from%3D2026-11-10%26to%3D2026-11-20'`
 *
 * @param search The query string of the search, without `?`, as `queryStringOf()` writes it
 */
export const hitHref = (hit: SearchHit, search: string): string =>
	pageHref(hit.key, { time: timeInUrl(hit.version.capturedAt, true), search });

// The second sentence of the message for what is not a date
const DATE_HINT = 'Write a date as dd.mm.yyyy, such as 27.11.2026.';

/**
 * Writes the message for what was typed in a field for a date and is not a date.
 *
 * @example
 * `notADate('31.02.2026')` → `{ heading: '“31.02.2026” is not a date.', body: 'Write a date as dd.mm.yyyy, such as 27.11.2026.' }`
 */
export const notADate = (typed: string): { heading: string; body: string } => ({
	heading: `“${typed}” is not a date.`,
	body: DATE_HINT,
});

/**
 * Writes the message for a period of a search that is not searched for: a field that is not a date, or a period that
 * ends before it starts. Undefined for a period that is searched for. When both fields are not dates, the heading
 * names both values. The dates of a period that ends before it starts are written as the fields have them.
 *
 * @example
 * `periodMessage({}, { from: '31.02.2026' })` → `{ heading: '“31.02.2026” is not a date.', body: 'Write a date as dd.mm.yyyy, such as 27.11.2026.' }`
 *
 * `periodMessage({}, { from: '31.02.2026', to: 'i dag' })`
 * → `{ heading: '“31.02.2026” and “i dag” are not dates.', body: 'Write a date as dd.mm.yyyy, such as 27.11.2026.' }`
 *
 * `periodMessage({ from: '2026-11-20', to: '2026-11-10' }, {})`
 * → `{ heading: 'The period ends before it starts.', body: '“From” is 20.11.2026, and “To” is 10.11.2026.' }`
 *
 * `periodMessage({ from: '2026-11-10', to: '2026-11-20' }, {})` → `undefined`
 *
 * @param period The days of the period as yyyy-mm-dd, as `searchOf()` reads them
 * @param notDates What was typed in the fields and is not a date
 */
export const periodMessage = (
	period: { from?: string; to?: string },
	notDates: NotDates
): { heading: string; body: string } | undefined => {
	if (notDates.from !== undefined && notDates.to !== undefined) {
		return { heading: `“${notDates.from}” and “${notDates.to}” are not dates.`, body: DATE_HINT };
	}
	const typed = notDates.from ?? notDates.to;
	if (typed !== undefined) return notADate(typed);
	const { from, to } = period;
	if (from === undefined || to === undefined || !endsBeforeStart(period)) return undefined;
	return {
		heading: 'The period ends before it starts.',
		body: `“From” is ${fieldDate(from)}, and “To” is ${fieldDate(to)}.`,
	};
};

/**
 * Writes an answer of "Open a historical page" that is not a page to open: its heading, its text, and its links. The
 * URL in the text of `other-url` is a run of its own, in the monospaced font.
 *
 * @example
 * ```ts
 * answerText({ answer: 'before-first', key: 'baf59cae-6de9-48fb-b8fb-4d873a275112:no', on: '2020-03-01',
 *   first: { number: 1, capturedAt: '2021-05-10T11:03:55.468Z' }, title: 'Arbeidsavklaringspenger (AAP) - nav.no' }, coverage)
 * // { tone: 'plain', heading: 'The archive has nothing for this page on 1 March 2020.',
 * //   body: [{ text: 'The first version of Arbeidsavklaringspenger (AAP) in the archive is from 10 May 2021.' }],
 * //   actions: [{ label: 'Open the first version',
 * //     href: '/page/baf59cae-6de9-48fb-b8fb-4d873a275112:no/2021-05-10T11:03:55.468Z', dark: true }] }
 *
 * answerText({ answer: 'never' }, { from: '2019-12-01T19:46:03.057Z' })
 * // { tone: 'plain', heading: 'The archive has no page that has had this URL.',
 * //   body: [{ text: 'Check the URL, or search for words from the page. A page from before December 2019 is in the old CMS archive.' }],
 * //   actions: [{ label: 'Search the text', href: '/', dark: true },
 * //     { label: 'Open the old CMS archive', href: 'https://cms-arkiv.ansatt.nav.no/sbs', external: true }] }
 * ```
 *
 * @param coverage What the archive covers. Only `never` uses it.
 */
export const answerText = (answer: Exclude<UrlAnswer, { answer: 'page' }>, coverage: Coverage): AnswerText => {
	if (answer.answer === 'never') {
		const check = 'Check the URL, or search for words from the page.';
		return {
			tone: 'plain',
			heading: 'The archive has no page that has had this URL.',
			body: [
				{
					text:
						coverage.from === undefined
							? check
							: `${check} A page from before ${monthAndYear(coverage.from)} is in the old CMS archive.`,
				},
			],
			actions: [
				{ label: 'Search the text', href: '/', dark: true },
				{ label: 'Open the old CMS archive', href: OLD_ARCHIVE_URL, external: true },
			],
		};
	}
	if (answer.answer === 'before-first') {
		const name = answer.title === undefined ? 'this page' : pageNameOf(answer.title);
		return {
			tone: 'plain',
			heading: `The archive has nothing for this page on ${longDate(answer.on)}.`,
			body: [{ text: `The first version of ${name} in the archive is from ${longDayOf(answer.first.capturedAt)}.` }],
			actions: [
				{
					label: 'Open the first version',
					href: pageHref(answer.key, { time: timeInUrl(answer.first.capturedAt, true) }),
					dark: true,
				},
			],
		};
	}
	const name = answer.title === undefined ? 'The page' : pageNameOf(answer.title);
	const on = longDate(answer.on);
	const follows = '. The history follows the page, not the URL.';
	const body: Run[] =
		answer.until !== undefined && answer.urlOnDate === answer.urlNow
			? [
					{ text: `${name} had this URL until ${longDayOf(answer.until)}. After that it is at ` },
					{ text: withoutScheme(answer.urlNow), mono: true },
					{ text: follows },
				]
			: [
					{
						text:
							answer.until !== undefined
								? `${name} had this URL until ${longDayOf(answer.until)}. On ${on} it was at `
								: answer.since !== undefined
									? `${name} got this URL on ${longDayOf(answer.since)}. On ${on} it was at `
									: `${name} moved to this URL at a time that the archive does not have. On ${on} it was at `,
					},
					{ text: withoutScheme(answer.urlOnDate), mono: true },
					{ text: follows },
				];
	return {
		tone: 'info',
		heading: `On ${on} the page was at another URL.`,
		body,
		actions: [{ label: `Open the page as it was on ${on}`, href: pageHref(answer.key, { on: answer.on }), dark: true }],
	};
};
