// node:test's test() returns a promise the runner tracks itself
/* oxlint-disable typescript/no-floating-promises */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { SearchHit } from '@navikt/navno-archive-client';
import {
	answerText,
	coverageCrumb,
	coverageLine,
	hitHref,
	hitSource,
	hitsNote,
	hitsRange,
	hitUrl,
	kindOf,
	matchCount,
	notADate,
	periodMessage,
	resultsHeading,
	searchLabel,
} from '#lib/findWording.ts';
import { PERIOD_FILTER, PERIOD_HEADINGS } from '#lib/periodFilter.ts';

const AAP = 'baf59cae-6de9-48fb-b8fb-4d873a275112:no';
const COVERAGE = { from: '2019-12-01T19:46:03.057Z', checkedSince: '2026-12-05T01:11:00.000Z' };
const NBSP = String.fromCodePoint(0xa0);

// A hit of /aap: its 38th version, which was replaced by the 39th, the newest, on the site now
const hitOf = (fields: Partial<SearchHit> = {}): SearchHit => ({
	key: AAP,
	title: 'Arbeidsavklaringspenger (AAP) - nav.no',
	url: 'https://www.nav.no/aap',
	type: 'no.nav.navno:content-page-with-sidemenus',
	lang: 'no',
	version: { number: 38, capturedAt: '2026-11-03T15:07:37.045Z', until: '2026-11-20T08:00:00.000Z' },
	excerpt: [],
	matchingVersions: 6,
	firstMatchAt: '2021-07-01T10:00:00.000Z',
	today: {
		status: 'page',
		number: 39,
		capturedAt: '2026-11-20T08:00:00.000Z',
		lastSeenUrl: 'https://www.nav.no/aap',
	},
	...fields,
});

const counted = (matchingVersions: number, number: number) =>
	hitOf({
		matchingVersions,
		today: { status: 'page', number, capturedAt: '2026-11-20T08:00:00.000Z', lastSeenUrl: 'https://www.nav.no/aap' },
	});

describe('the top bar and the start page', () => {
	test('writes the month of the oldest snapshot after "CMS archive", and nothing for an empty archive', () => {
		assert.equal(coverageCrumb(COVERAGE), 'nav.no, December 2019 until today');
		assert.equal(coverageCrumb({}), undefined);
	});

	test('writes what the archive covers, and when the whole site was last checked', () => {
		assert.equal(
			coverageLine(COVERAGE),
			'The archive has nav.no from December 2019 until today. The whole site was last checked on 5 December 2026 at 02:11.'
		);
	});

	test('writes the first sentence alone without a time of the last check', () => {
		assert.equal(coverageLine({ from: COVERAGE.from }), 'The archive has nav.no from December 2019 until today.');
	});

	test('writes that an empty archive has no pages', () => {
		assert.equal(coverageLine({}), 'The archive has no pages yet.');
	});

	test('names a search by its text, and a search without words as "Search"', () => {
		assert.equal(searchLabel('arbeidsevne'), 'Search: “arbeidsevne”');
		assert.equal(searchLabel(' arbeidsevne '), 'Search: “arbeidsevne”');
		assert.equal(searchLabel(''), 'Search');
	});

	test('names a search as "Search" when its text has no letter and no digit, as the search reads no words in it', () => {
		assert.equal(searchLabel('---'), 'Search');
		assert.equal(searchLabel(' "" '), 'Search');
		assert.equal(searchLabel('-aap-'), 'Search: “-aap-”');
	});
});

describe('the heading of the hits', () => {
	test('counts the pages that have the words', () => {
		assert.equal(resultsHeading(38, { text: ' arbeidsevne ' }), '38 pages have “arbeidsevne” in at least one version');
		assert.equal(resultsHeading(1, { text: 'arbeidsevne' }), '1 page has “arbeidsevne” in at least one version');
		assert.equal(resultsHeading(0, { text: 'finnesikkeord' }), 'No page has “finnesikkeord” in any version');
	});

	test('says that the search has filters', () => {
		assert.equal(
			resultsHeading(2, { text: 'arbeidsevne', from: '2026-11-10', to: '2026-11-20' }),
			'2 pages have “arbeidsevne” in at least one version, with these filters'
		);
		assert.equal(
			resultsHeading(0, { text: 'aap', to: '2020-01-01' }),
			'No page has “aap” in any version, with these filters'
		);
	});

	test('counts each filter: a period, a type, a language, a start of the URL, and one or two statuses', () => {
		const withFilters = ', with these filters';
		assert.ok(resultsHeading(3, { text: 'aap', from: '2026-11-10' }).endsWith(withFilters));
		assert.ok(resultsHeading(3, { text: 'aap', to: '2026-11-10' }).endsWith(withFilters));
		assert.ok(resultsHeading(3, { text: 'aap', types: ['no.nav.navno:main-article'] }).endsWith(withFilters));
		assert.ok(resultsHeading(3, { text: 'aap', languages: ['nn'] }).endsWith(withFilters));
		assert.ok(resultsHeading(3, { text: 'aap', urlPrefix: 'www.nav.no/no/' }).endsWith(withFilters));
		assert.ok(resultsHeading(3, { text: 'aap', statuses: ['gone'] }).endsWith(withFilters));
		assert.ok(resultsHeading(3, { text: 'aap', statuses: ['page', 'redirect'] }).endsWith(withFilters));
	});

	test('counts no filter for every status, for none, and for a start of the URL that is the whole site', () => {
		const heading = '3 pages have “aap” in at least one version';
		assert.equal(resultsHeading(3, { text: 'aap', statuses: ['page', 'gone', 'redirect'] }), heading);
		assert.equal(resultsHeading(3, { text: 'aap', statuses: [] }), heading);
		assert.equal(resultsHeading(3, { text: 'aap', types: [], languages: [] }), heading);
		assert.equal(resultsHeading(3, { text: 'aap', urlPrefix: 'www.nav.no/' }), heading);
	});

	test('counts the pages of the archive for a search without words', () => {
		assert.equal(resultsHeading(205, { text: '' }), 'The archive has 205 pages');
		assert.equal(resultsHeading(1, { text: '' }), 'The archive has 1 page');
		assert.equal(resultsHeading(0, { text: '' }), 'The archive has no pages');
	});

	test('counts the pages that pass the filters for a search without words', () => {
		assert.equal(resultsHeading(3, { text: '', statuses: ['gone'] }), '3 pages pass these filters');
		assert.equal(resultsHeading(1, { text: '', languages: ['en'] }), '1 page passes these filters');
		assert.equal(resultsHeading(0, { text: '', from: '2026-11-10' }), 'No page passes these filters');
	});

	test('takes a text without a letter or a digit as a search without words, as the search does', () => {
		assert.equal(resultsHeading(205, { text: '-' }), 'The archive has 205 pages');
	});

	test('writes a count from 1000 with a no-break space', () => {
		assert.equal(resultsHeading(16000, { text: '' }), `The archive has 16${NBSP}000 pages`);
		assert.equal(
			resultsHeading(1234567, { text: 'aap' }),
			`1${NBSP}234${NBSP}567 pages have “aap” in at least one version`
		);
		assert.equal(resultsHeading(999, { text: '', statuses: ['gone'] }), '999 pages pass these filters');
		assert.equal(resultsHeading(16000, { text: '', statuses: ['gone'] }), `16${NBSP}000 pages pass these filters`);
	});
});

describe('the paging', () => {
	test('writes which hits the page shows', () => {
		assert.equal(hitsRange({ first: 1, shown: 10, total: 38 }), 'Hits 1–10 of 38');
		assert.equal(hitsRange({ first: 11, shown: 2, total: 12 }), 'Hits 11–12 of 12');
		assert.equal(hitsRange({ first: 11, shown: 1, total: 11 }), 'Hit 11 of 11');
		assert.equal(hitsRange({ first: 9991, shown: 10, total: 16000 }), `Hits 9${NBSP}991–10${NBSP}000 of 16${NBSP}000`);
	});

	test('writes a note only when the search has more hits than can be shown', () => {
		assert.equal(
			hitsNote(16000, 10000),
			`Only the first 10${NBSP}000 hits of a search can be shown. Add a word or a filter to see the rest.`
		);
		assert.equal(hitsNote(38, 40), undefined);
		assert.equal(hitsNote(40, 40), undefined);
	});
});

describe('a hit', () => {
	test('writes the URL of a hit without its scheme', () => {
		assert.equal(hitUrl(hitOf()), 'www.nav.no/aap');
		assert.equal(hitUrl(hitOf({ today: undefined })), 'www.nav.no/aap');
	});

	test('writes the URL that a page redirects from now, and the URL it redirects to', () => {
		const today = {
			status: 'redirect' as const,
			number: 40,
			capturedAt: '2024-05-12T08:00:00.000Z',
			lastSeenUrl: 'https://www.nav.no/gammel',
		};
		assert.equal(
			hitUrl(hitOf({ url: 'https://www.nav.no/gammel', today: { ...today, location: 'https://www.nav.no/ny' } })),
			'www.nav.no/gammel → www.nav.no/ny'
		);
		assert.equal(
			hitUrl(hitOf({ url: 'https://www.nav.no/eldre', today: { ...today, location: 'https://www.nav.no/ny' } })),
			'www.nav.no/gammel → www.nav.no/ny',
			'the URL that redirects now, and not the URL of the version that the hit shows'
		);
		assert.equal(hitUrl(hitOf({ url: 'https://www.nav.no/gammel', today })), 'www.nav.no/gammel');
		assert.equal(
			hitUrl(hitOf({ url: 'https://www.nav.no/gammel', today: { ...today, location: 'https://www.nav.no/gammel' } })),
			'www.nav.no/gammel'
		);
	});

	test('writes the type and the language of a hit', () => {
		assert.equal(kindOf('no.nav.navno:content-page-with-sidemenus', 'no'), 'Product page · Bokmål');
		assert.equal(kindOf(undefined, 'nn'), 'Nynorsk');
		assert.equal(kindOf('no.nav.navno:office-page'), 'Office page');
		assert.equal(kindOf(), undefined);
	});

	test('says that the excerpt is from the version on the site now', () => {
		const newest = hitOf({ version: { number: 39, capturedAt: '2026-11-03T15:07:37.045Z' } });
		assert.equal(hitSource(newest), 'From the version that is on the site now, in force since 3 Nov 2026.');
	});

	test('says that the excerpt is from the last version before a removal or a redirect', () => {
		const version = { number: 3, capturedAt: '2025-05-12T08:00:00.000Z', until: '2025-09-01T06:00:00.000Z' };
		const today = { number: 4, capturedAt: '2025-09-01T06:00:00.000Z', lastSeenUrl: 'https://www.nav.no/aap' };
		assert.equal(
			hitSource(hitOf({ version, today: { ...today, status: 'gone' } })),
			'From the last version before the page was removed, in force 12 May 2025 – 1 Sep 2025.'
		);
		assert.equal(
			hitSource(
				hitOf({
					version: { number: 3, capturedAt: '2024-02-02T08:00:00.000Z', until: '2024-05-12T08:00:00.000Z' },
					today: { ...today, status: 'redirect' },
				})
			),
			'From the last version before the redirect, in force 2 Feb 2024 – 12 May 2024.'
		);
	});

	test('says that the excerpt is from an earlier version', () => {
		const version = { number: 30, capturedAt: '2026-07-01T08:00:00.000Z', until: '2026-08-15T08:00:00.000Z' };
		assert.equal(hitSource(hitOf({ version })), 'From an earlier version, in force 1 Jul 2026 – 15 Aug 2026.');
		const today = { number: 4, capturedAt: '2025-09-01T06:00:00.000Z', lastSeenUrl: 'https://www.nav.no/aap' };
		assert.equal(
			hitSource(hitOf({ version: { ...version, number: 2 }, today: { ...today, status: 'gone' } })),
			'From an earlier version, in force 1 Jul 2026 – 15 Aug 2026.'
		);
	});

	test('says when the version of a page without a document was in force', () => {
		const version = { number: 3, capturedAt: '2024-02-02T08:00:00.000Z' };
		assert.equal(hitSource(hitOf({ version, today: undefined })), 'From a version in force since 2 Feb 2024.');
		const removed = { status: 'gone' as const, number: 3, capturedAt: '2024-02-02T08:00:00.000Z', lastSeenUrl: '' };
		assert.equal(
			hitSource(hitOf({ version, today: removed })),
			'From a version in force since 2 Feb 2024.',
			'a version that was not replaced, of a page whose document says it is removed'
		);
	});

	test('links to the version of the hit by its time with the decimals, with the search', () => {
		assert.equal(
			hitHref(hitOf(), 'q=arbeidsevne&from=2026-11-10&to=2026-11-20'),
			`/page/${AAP}/2026-11-03T15:07:37.045Z?search=q%3Darbeidsevne%26from%3D2026-11-10%26to%3D2026-11-20`
		);
		assert.equal(hitHref(hitOf(), ''), `/page/${AAP}/2026-11-03T15:07:37.045Z?search=`);
	});
});

describe('the count of the versions that match', () => {
	test('counts the versions with one word', () => {
		const hit = hitOf({
			matchingVersions: 448,
			firstMatchAt: '2021-06-21T10:00:00.000Z',
			today: { status: 'page', number: 465, capturedAt: '2026-11-20T08:00:00.000Z', lastSeenUrl: '' },
		});
		assert.equal(
			matchCount(hit, { text: 'arbeidsevne' }),
			"The word is in 448 of the page's 465 versions, first on 21 Jun 2021."
		);
	});

	test('writes both, all and only for a word in every version', () => {
		const firstAt = { firstMatchAt: '2020-08-14T12:19:09.859Z' };
		assert.equal(
			matchCount({ ...counted(2, 2), ...firstAt }, { text: 'arbeidsevne' }),
			"The word is in both of the page's 2 versions, first on 14 Aug 2020."
		);
		assert.equal(
			matchCount({ ...counted(5, 5), firstMatchAt: '2023-01-10T08:00:00.000Z' }, { text: 'arbeidsevne' }),
			"The word is in all of the page's 5 versions, first on 10 Jan 2023."
		);
		assert.equal(matchCount(counted(1, 1), { text: 'arbeidsevne' }), "The word is in the page's only version.");
	});

	test('writes no first day when one version has the word', () => {
		assert.equal(matchCount(counted(1, 4), { text: 'arbeidsevne' }), "The word is in 1 of the page's 4 versions.");
	});

	test('names a phrase, and more than one word or phrase', () => {
		assert.equal(
			matchCount(hitOf(), { text: '"10–14"' }),
			"The phrase is in 6 of the page's 39 versions, first on 1 Jul 2021."
		);
		assert.equal(
			matchCount(hitOf(), { text: 'nedsatt arbeidsevne' }),
			"The words are in 6 of the page's 39 versions, first on 1 Jul 2021."
		);
		assert.equal(
			matchCount(hitOf(), { text: 'aap "rett til"' }),
			"The words are in 6 of the page's 39 versions, first on 1 Jul 2021."
		);
	});

	test('says that the versions match the search when it has a filter on the versions', () => {
		const query = { text: 'arbeidsevne', from: '2026-11-10', to: '2026-11-20' };
		const firstAt = { firstMatchAt: '2023-01-10T08:00:00.000Z' };
		assert.equal(
			matchCount({ ...counted(3, 14), ...firstAt }, query),
			"3 of the page's 14 versions match the search, first on 10 Jan 2023."
		);
		assert.equal(matchCount(counted(1, 39), query), "1 of the page's 39 versions matches the search.");
		assert.equal(
			matchCount({ ...counted(2, 2), ...firstAt }, query),
			"Both of the page's 2 versions match the search, first on 10 Jan 2023."
		);
		assert.equal(
			matchCount({ ...counted(5, 5), ...firstAt }, query),
			"All of the page's 5 versions match the search, first on 10 Jan 2023."
		);
		assert.equal(matchCount(counted(1, 1), query), "The page's only version matches the search.");
	});

	test('counts a type, a language and a start of the URL as a filter on the versions', () => {
		const sentence = "1 of the page's 4 versions matches the search.";
		assert.equal(matchCount(counted(1, 4), { text: 'aap', types: ['no.nav.navno:main-article'] }), sentence);
		assert.equal(matchCount(counted(1, 4), { text: 'aap', languages: ['nn'] }), sentence);
		assert.equal(matchCount(counted(1, 4), { text: 'aap', urlPrefix: 'www.nav.no/no/' }), sentence);
		assert.equal(matchCount(counted(1, 4), { text: '', to: '2020-01-01' }), sentence);
	});

	test('counts no filter on the versions for a status, or for a start of the URL that is the whole site', () => {
		const sentence = "The word is in 1 of the page's 4 versions.";
		assert.equal(matchCount(counted(1, 4), { text: 'aap', statuses: ['gone'] }), sentence);
		assert.equal(matchCount(counted(1, 4), { text: 'aap', urlPrefix: 'www.nav.no/' }), sentence);
	});

	test('writes a count from 1000 with a no-break space', () => {
		assert.equal(
			matchCount({ ...counted(1200, 2500), firstMatchAt: '2021-06-21T10:00:00.000Z' }, { text: 'aap' }),
			`The word is in 1${NBSP}200 of the page's 2${NBSP}500 versions, first on 21 Jun 2021.`
		);
	});

	test('writes nothing without words and without a filter on the versions, or for a page without a document', () => {
		assert.equal(matchCount(hitOf(), { text: '' }), undefined);
		assert.equal(matchCount(hitOf(), { text: '', statuses: ['page'] }), undefined);
		assert.equal(matchCount(hitOf({ today: undefined }), { text: 'arbeidsevne' }), undefined);
	});
});

describe('a date that is not a date', () => {
	test('writes what was typed, and how to write a date', () => {
		assert.deepEqual(notADate('31.02.2026'), {
			heading: '“31.02.2026” is not a date.',
			body: 'Write a date as dd.mm.yyyy, such as 27.11.2026.',
		});
	});
});

describe('a period that is not searched for', () => {
	const HINT = 'Write a date as dd.mm.yyyy, such as 27.11.2026.';

	test('writes what was typed in the one field that is not a date', () => {
		assert.deepEqual(periodMessage({ to: '2026-11-20' }, { from: '31.02.2026' }), {
			heading: '“31.02.2026” is not a date.',
			body: HINT,
		});
		assert.deepEqual(periodMessage({ from: '2026-11-20' }, { to: 'i dag' }), {
			heading: '“i dag” is not a date.',
			body: HINT,
		});
	});

	test('names both values when both fields are not dates', () => {
		assert.deepEqual(periodMessage({}, { from: '31.02.2026', to: 'i dag' }), {
			heading: '“31.02.2026” and “i dag” are not dates.',
			body: HINT,
		});
	});

	test('says that a period ends before it starts, with the two dates as the fields have them', () => {
		assert.deepEqual(periodMessage({ from: '2026-11-20', to: '2026-11-10' }, {}), {
			heading: 'The period ends before it starts.',
			body: '“From” is 20.11.2026, and “To” is 10.11.2026.',
		});
	});

	test('writes nothing for a period that is searched for: in order, of one day, open at one end, or none', () => {
		assert.equal(periodMessage({ from: '2026-11-10', to: '2026-11-20' }, {}), undefined);
		assert.equal(periodMessage({ from: '2026-11-20', to: '2026-11-20' }, {}), undefined);
		assert.equal(periodMessage({ from: '2099-01-01' }, {}), undefined);
		assert.equal(periodMessage({ to: '2026-11-10' }, {}), undefined);
		assert.equal(periodMessage({}, {}), undefined);
	});
});

describe('the answers of "Open a historical page"', () => {
	test('writes that no page has had the URL, with the month of the oldest snapshot, and two links', () => {
		assert.deepEqual(answerText({ answer: 'never' }, COVERAGE), {
			tone: 'plain',
			heading: 'The archive has no page that has had this URL.',
			body: [
				{
					text: 'Check the URL, or search for words from the page. A page from before December 2019 is in the old CMS archive.',
				},
			],
			actions: [
				{ label: 'Search the text', href: '/', dark: true },
				{ label: 'Open the old CMS archive', href: 'https://cms-arkiv.ansatt.nav.no/sbs', external: true },
			],
		});
	});

	test('writes the first sentence alone for an empty archive', () => {
		assert.deepEqual(answerText({ answer: 'never' }, {}).body, [
			{ text: 'Check the URL, or search for words from the page.' },
		]);
	});

	test('writes when the first version of the page is from, and links to it by its time with the decimals', () => {
		const answer = {
			answer: 'before-first' as const,
			key: AAP,
			on: '2020-03-01',
			first: { number: 1, capturedAt: '2021-05-10T11:03:55.468Z' },
		};
		assert.deepEqual(answerText({ ...answer, title: 'Arbeidsavklaringspenger (AAP) - nav.no' }, COVERAGE), {
			tone: 'plain',
			heading: 'The archive has nothing for this page on 1 March 2020.',
			body: [{ text: 'The first version of Arbeidsavklaringspenger (AAP) in the archive is from 10 May 2021.' }],
			actions: [{ label: 'Open the first version', href: `/page/${AAP}/2021-05-10T11:03:55.468Z`, dark: true }],
		});
		assert.deepEqual(answerText(answer, COVERAGE).body, [
			{ text: 'The first version of this page in the archive is from 10 May 2021.' },
		]);
	});

	test('writes the date of the first version in Norway', () => {
		const answer = {
			answer: 'before-first' as const,
			key: AAP,
			on: '2020-03-01',
			first: { number: 1, capturedAt: '2021-05-09T22:30:00.000Z' },
		};
		assert.deepEqual(answerText(answer, COVERAGE).body, [
			{ text: 'The first version of this page in the archive is from 10 May 2021.' },
		]);
	});

	const OTHER_URL = {
		answer: 'other-url' as const,
		key: 'c:no',
		on: '2026-11-27',
		urlOnDate: 'https://www.nav.no/ny',
		urlNow: 'https://www.nav.no/ny',
		title: 'Side C - nav.no',
	};
	const FOLLOWS = { text: '. The history follows the page, not the URL.' };

	test('writes that the page moved away from the URL, and where it is now', () => {
		assert.deepEqual(answerText({ ...OTHER_URL, until: '2024-02-04T08:00:00.000Z' }, COVERAGE), {
			tone: 'info',
			heading: 'On 27 November 2026 the page was at another URL.',
			body: [
				{ text: 'Side C had this URL until 4 February 2024. After that it is at ' },
				{ text: 'www.nav.no/ny', mono: true },
				FOLLOWS,
			],
			actions: [{ label: 'Open the page as it was on 27 November 2026', href: '/page/c:no?on=2026-11-27', dark: true }],
		});
	});

	test('writes "The page" for a page without a title', () => {
		const { title: _title, ...withoutTitle } = OTHER_URL;
		assert.deepEqual(answerText({ ...withoutTitle, until: '2024-02-04T08:00:00.000Z' }, COVERAGE).body[0], {
			text: 'The page had this URL until 4 February 2024. After that it is at ',
		});
	});

	test('writes the URL on the date of a page that moved again after the date', () => {
		const answer = {
			...OTHER_URL,
			key: 'm:no',
			on: '2024-06-01',
			urlOnDate: 'https://www.nav.no/andre',
			urlNow: 'https://www.nav.no/tredje',
			until: '2024-02-04T08:00:00.000Z',
			title: 'Side M - nav.no',
		};
		const text = answerText(answer, COVERAGE);
		assert.equal(text.heading, 'On 1 June 2024 the page was at another URL.');
		assert.deepEqual(text.body, [
			{ text: 'Side M had this URL until 4 February 2024. On 1 June 2024 it was at ' },
			{ text: 'www.nav.no/andre', mono: true },
			FOLLOWS,
		]);
		assert.deepEqual(text.actions, [
			{ label: 'Open the page as it was on 1 June 2024', href: '/page/m:no?on=2024-06-01', dark: true },
		]);
	});

	test('writes when the page got the URL after the date', () => {
		const answer = {
			...OTHER_URL,
			on: '2021-06-01',
			urlOnDate: 'https://www.nav.no/gammel',
			since: '2024-02-04T08:00:00.000Z',
		};
		assert.deepEqual(answerText(answer, COVERAGE).body, [
			{ text: 'Side C got this URL on 4 February 2024. On 1 June 2021 it was at ' },
			{ text: 'www.nav.no/gammel', mono: true },
			FOLLOWS,
		]);
	});

	test('writes that the archive does not have the time the page moved to the URL', () => {
		const answer = {
			...OTHER_URL,
			key: 'q:no',
			on: '2020-06-01',
			urlOnDate: 'https://www.nav.no/q-gammel',
			urlNow: 'https://www.nav.no/flyttet-til',
			title: 'Side Q - nav.no',
		};
		assert.deepEqual(answerText(answer, COVERAGE).body, [
			{ text: 'Side Q moved to this URL at a time that the archive does not have. On 1 June 2020 it was at ' },
			{ text: 'www.nav.no/q-gammel', mono: true },
			FOLLOWS,
		]);
	});
});

describe('the filter of a period', () => {
	test('has the heading that is drawn for the way that is drawn, and another for the other way', () => {
		assert.equal(PERIOD_FILTER, 'on-site');
		assert.equal(PERIOD_HEADINGS[PERIOD_FILTER], 'On the site between');
		assert.equal(PERIOD_HEADINGS.changed, 'Changed between');
	});
});
