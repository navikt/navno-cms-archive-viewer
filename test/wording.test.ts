// node:test's test() returns a promise the runner tracks itself
/* oxlint-disable typescript/no-floating-promises */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { type Version, type Entry, entriesOf } from '@navikt/navno-archive-client';
import { pagesAround, yearsOf } from '#lib/history.ts';
import {
	countOf,
	entryProblemTitle,
	entryTabTitle,
	EXPORT_TEXT,
	exportFailed,
	exportLine,
	exportMade,
	exportNote,
	fileFacts,
	firstOf,
	headingOf,
	historyLabel,
	historyNote,
	inForceShort,
	lastCheckedFact,
	linkedIntro,
	linkedShownOf,
	linkedSince,
	NO_SNAPSHOT,
	NO_VERSION,
	notFoundText,
	openTargetText,
	periodFact,
	previewTitle,
	periodLabel,
	periodOf,
	redirectHeading,
	redirectText,
	referenceNote,
	referenceOf,
	savedFact,
	SELF_REDIRECT_TEXT,
	selfRedirectHeading,
	shownLabel,
	sinceOf,
	sourceNote,
	statusTag,
	tabTitle,
	tooLargeToPreview,
	whyOf,
	yearCount,
} from '#lib/wording.ts';

// Makes a version of a page, with the fields that the test gives
const version = (number: number, capturedAt: string, fields: Partial<Version> = {}): Version => ({
	key: 'aaaa:no',
	number,
	status: 'page',
	capturedAt,
	cause: 'replay',
	url: 'https://www.nav.no/side',
	...fields,
});

// Returns the entry with a number from a history
const numbered = (entries: Entry[], number: number): Entry => {
	const entry = entries.find((other) => other.number === number);
	assert.ok(entry, `entry ${number}`);
	return entry;
};

// Returns the entries of a history from a year
const numberedYear = (entries: Entry[], year: number): Entry[] =>
	yearsOf(entries).find((other) => other.year === year)?.entries ?? [];

// A page with a long history, as /aap: last checked after its newest version
const AAP = entriesOf([
	version(1, '2021-05-10T11:03:55.468Z', { url: 'https://www.nav.no/aap', version: { id: 'a' } }),
	version(2, '2021-07-02T07:30:00.000Z', { url: 'https://www.nav.no/aap', version: { id: 'a' } }),
	version(3, '2026-08-15T05:00:00.000Z', { url: 'https://www.nav.no/aap', version: { id: 'b' } }),
	version(4, '2026-11-03T15:07:37.045Z', { url: 'https://www.nav.no/aap', version: { id: 'c' } }),
]);
const AAP_CHECKED = '2026-12-05T01:11:00.000Z';

// The table: two versions, a removal, and the page on the site again. It was not checked after the newest
const TABLE = entriesOf([
	version(1, '2020-08-14T12:19:09.859Z', { version: { id: 't1' }, hash: '1:t1' }),
	version(2, '2021-06-03T14:01:31.995Z', { version: { id: 't2' }, hash: '1:t2' }),
	version(3, '2026-12-04T09:15:00.000Z', { status: 'gone', cause: 'invalidation' }),
	version(4, '2026-12-05T07:30:00.000Z', { cause: 'invalidation', hash: '1:t3' }),
]);

// A page that redirects now
const MOVED = entriesOf([
	version(1, '2023-02-02T09:41:00.000Z', { version: { id: 'm1' } }),
	version(2, '2025-02-03T08:00:00.000Z', {
		status: 'redirect',
		cause: 'sweep',
		location: 'https://www.nav.no/hjelpemidler/nn',
	}),
]);

// A page that only the ingester has stored
const LIVE = entriesOf([
	version(1, '2025-02-03T08:00:05.000Z', { cause: 'sweep' }),
	version(2, '2026-12-05T08:14:00.000Z', { cause: 'invalidation' }),
]);

// A page that is removed now
const REMOVED = entriesOf([
	version(1, '2022-03-08T09:00:00.000Z'),
	version(2, '2022-04-01T07:00:00.000Z'),
	version(3, '2022-09-01T06:00:00.000Z', { status: 'gone' }),
]);

// A removal with a redirect after it, and a redirect with a page after it
const GONE_THEN_REDIRECT = entriesOf([
	version(1, '2024-05-12T08:00:00.000Z'),
	version(2, '2024-09-01T06:00:00.000Z', { status: 'gone', cause: 'sweep' }),
	version(3, '2024-10-14T08:02:00.000Z', { status: 'redirect', cause: 'sweep', location: 'https://www.nav.no/ny' }),
	version(4, '2025-03-01T09:00:00.000Z', { cause: 'sweep' }),
]);

// Redirects to the URL of the page itself: without a location, and with its own URL as the location
const TO_ITSELF = entriesOf([
	version(1, '2024-04-01T09:00:00.000Z'),
	version(2, '2024-05-01T09:00:00.000Z', { status: 'redirect', cause: 'sweep' }),
	version(3, '2024-06-01T09:00:00.000Z', { status: 'redirect', cause: 'sweep', location: 'https://www.nav.no/side' }),
]);

describe('statusTag', () => {
	test('writes what the page is on the site now', () => {
		assert.equal(statusTag({ status: 'page', capturedAt: '2026-11-03T15:07:37.045Z' }), 'On the site now');
		assert.equal(statusTag({ status: 'gone', capturedAt: '2022-09-01T06:00:00.000Z' }), 'Removed 1 Sep 2022');
		assert.equal(
			statusTag({ status: 'redirect', capturedAt: '2025-02-03T08:00:00.000Z' }),
			'Redirects since 3 Feb 2025'
		);
	});
});

describe('countOf', () => {
	test('counts versions when every entry is a page', () => {
		assert.equal(countOf(39, AAP), '39 versions');
		assert.equal(countOf(1, AAP), '1 version');
	});

	test('counts entries when the history has a removal or a redirect, also for a year that has none', () => {
		assert.equal(countOf(4, TABLE), '4 entries');
		assert.equal(countOf(1, TABLE), '1 entry');
		assert.equal(countOf(2, MOVED), '2 entries');
	});
});

describe('sinceOf and firstOf', () => {
	test('writes the month of the oldest entry', () => {
		assert.equal(sinceOf(AAP), 'since May 2021');
		assert.equal(sinceOf(MOVED), 'since February 2023');
	});

	test('writes the day of the oldest entry of a year', () => {
		assert.equal(firstOf(AAP.filter((entry) => entry.capturedAt.startsWith('2021'))), 'the first on 10 May');
		assert.equal(firstOf(REMOVED), 'the first on 8 March');
	});

	test('writes the month and the day in Norway, around the new year', () => {
		const newYear = entriesOf([version(1, '2023-12-31T23:30:00.000Z')]);

		assert.equal(sinceOf(newYear), 'since January 2024');
		assert.equal(firstOf(newYear), 'the first on 1 January');
	});

	test('writes nothing for no entries', () => {
		assert.equal(sinceOf([]), undefined);
		assert.equal(firstOf([]), undefined);
	});
});

describe('historyLabel', () => {
	test('writes what happened at each kind of entry', () => {
		assert.equal(historyLabel(numbered(AAP, 1)), 'The first version in the archive');
		assert.equal(historyLabel(numbered(AAP, 2)), 'Shared content changed');
		assert.equal(historyLabel(numbered(AAP, 3)), 'The page was edited');
		assert.equal(historyLabel(numbered(LIVE, 2)), 'The page changed');
		assert.equal(historyLabel(numbered(TABLE, 3)), 'Removed from nav.no');
		assert.equal(historyLabel(numbered(TABLE, 4)), 'Published again, with changes');
		assert.equal(historyLabel(numbered(MOVED, 2)), 'Redirects to www.nav.no/hjelpemidler/nn');
	});

	test('writes a page that came back with the checksum of the version before it as published without changes', () => {
		const back = entriesOf([
			version(1, '2024-01-01T08:00:00.000Z', { hash: '1:a' }),
			version(2, '2024-02-01T08:00:00.000Z', { status: 'gone' }),
			version(3, '2024-03-01T08:00:00.000Z', { hash: '1:a' }),
		]);

		assert.equal(historyLabel(numbered(back, 3)), 'Published again, without changes');
	});

	test('writes a redirect to the URL of the page itself, with or without a location, without a URL', () => {
		const toItself = entriesOf([
			version(1, '2024-01-01T08:00:00.000Z', { status: 'redirect' }),
			version(2, '2024-02-01T08:00:00.000Z', { status: 'redirect', location: 'https://www.nav.no/side' }),
		]);

		assert.equal(historyLabel(numbered(toItself, 1)), 'Redirects, but not to another URL');
		assert.equal(historyLabel(numbered(toItself, 2)), 'Redirects, but not to another URL');
		assert.equal(shownLabel(numbered(toItself, 2)), 'Redirects, but not to another URL · still so');
	});
});

describe('historyNote and shownLabel', () => {
	test('writes how long an entry was in force', () => {
		assert.equal(historyNote(numbered(AAP, 3)), '80 days');
		assert.equal(historyNote(numbered(TABLE, 3)), '22 hours');
	});

	test('writes that the newest entry still is in force', () => {
		assert.equal(historyNote(numbered(AAP, 4)), 'still on the site');
		assert.equal(historyNote(numbered(REMOVED, 3)), 'still so');
		assert.equal(historyNote(numbered(MOVED, 2)), 'still so');
	});

	test('writes the label and the note of the entry that is shown', () => {
		assert.equal(shownLabel(numbered(AAP, 4)), 'The page was edited · still on the site');
		assert.equal(shownLabel(numbered(TABLE, 3)), 'Removed from nav.no · 22 hours');
	});
});

describe('headingOf', () => {
	const today = '2026-12-07';

	test('writes the date of the last check for the newest version', () => {
		assert.equal(
			headingOf(numbered(AAP, 4), { checkedAt: AAP_CHECKED, today }),
			'The page as it was on 5 December 2026'
		);
	});

	test('writes the date that was asked for, and today for a date after today', () => {
		assert.equal(
			headingOf(numbered(AAP, 4), { on: '2026-11-27', checkedAt: AAP_CHECKED, today }),
			'The page as it was on 27 November 2026'
		);
		assert.equal(
			headingOf(numbered(AAP, 4), { on: '2030-01-01', checkedAt: AAP_CHECKED, today }),
			'The page as it was on 7 December 2026'
		);
		assert.equal(
			headingOf(numbered(AAP, 3), { on: '2026-09-01', checkedAt: AAP_CHECKED, today }),
			'The page as it was on 1 September 2026'
		);
	});

	test('writes the time of day for an older entry without a date', () => {
		assert.equal(
			headingOf(numbered(AAP, 3), { checkedAt: AAP_CHECKED, today }),
			'The page as it was on 15 August 2026 at 07:00'
		);
		assert.equal(
			headingOf(numbered(TABLE, 3), { checkedAt: '2026-12-05T07:30:00.000Z', today }),
			'On 4 December 2026 at 10:15 this page was not on nav.no'
		);
		assert.equal(
			headingOf(numbered(GONE_THEN_REDIRECT, 3), { checkedAt: '2025-03-01T09:00:00.000Z', today }),
			'On 14 October 2024 at 10:02 this URL sent visitors to another page'
		);
	});

	test('writes a removal and a redirect on a date', () => {
		assert.equal(
			headingOf(numbered(TABLE, 3), { on: '2026-12-04', checkedAt: '2026-12-05T07:30:00.000Z', today }),
			'On 4 December 2026 this page was not on nav.no'
		);
		assert.equal(
			headingOf(numbered(MOVED, 2), { checkedAt: '2025-02-03T08:00:00.000Z', today }),
			'On 3 February 2025 this URL sent visitors to another page'
		);
		assert.equal(
			headingOf(numbered(MOVED, 2), { checkedAt: '2026-12-05T01:11:00.000Z', today }),
			'On 5 December 2026 this URL sent visitors to another page'
		);
	});

	test('writes a redirect to the URL of the page itself as a redirect to no other URL', () => {
		assert.equal(
			headingOf(numbered(TO_ITSELF, 2), { checkedAt: '2024-06-01T09:00:00.000Z', today }),
			'On 1 May 2024 at 11:00 this URL answered with a redirect, but not to another URL'
		);
		assert.equal(
			headingOf(numbered(TO_ITSELF, 3), { checkedAt: '2024-06-01T09:00:00.000Z', today }),
			'On 1 June 2024 this URL answered with a redirect, but not to another URL'
		);
		assert.equal(
			headingOf(numbered(TO_ITSELF, 2), { on: '2024-05-10', checkedAt: '2024-06-01T09:00:00.000Z', today }),
			'On 10 May 2024 this URL answered with a redirect, but not to another URL'
		);
	});
});

describe('periodOf', () => {
	test('writes the newest version, with the last check when it is later', () => {
		assert.equal(
			periodOf(numbered(AAP, 4), { checkedAt: AAP_CHECKED }),
			'In force from 3 November 2026 at 16:07. Still on the site: last checked 5 December 2026 at 02:11.'
		);
		assert.equal(
			periodOf(numbered(LIVE, 2), { checkedAt: '2026-12-05T08:14:00.000Z' }),
			'In force from 5 December 2026 at 09:14. Still on the site.'
		);
	});

	test('writes an older version from and to', () => {
		assert.equal(
			periodOf(numbered(AAP, 3), { newer: numbered(AAP, 4), checkedAt: AAP_CHECKED }),
			'In force from 15 August 2026 at 07:00 to 3 November 2026 at 16:07.'
		);
	});

	test('writes a removal with what came after it', () => {
		assert.equal(
			periodOf(numbered(TABLE, 3), { newer: numbered(TABLE, 4), checkedAt: '2026-12-05T07:30:00.000Z' }),
			'Removed on 4 December 2026 at 10:15. Published again on 5 December 2026 at 08:30.'
		);
		assert.equal(
			periodOf(numbered(GONE_THEN_REDIRECT, 2), {
				newer: numbered(GONE_THEN_REDIRECT, 3),
				checkedAt: '2025-03-01T09:00:00.000Z',
			}),
			'Removed on 1 September 2024 at 08:00. The URL started to redirect on 14 October 2024 at 10:02.'
		);
	});

	test('writes the newest removal, with the last check when it is later', () => {
		assert.equal(
			periodOf(numbered(REMOVED, 3), { checkedAt: AAP_CHECKED }),
			'Removed on 1 September 2022 at 08:00. Last checked 5 December 2026 at 02:11.'
		);
		assert.equal(
			periodOf(numbered(REMOVED, 3), { checkedAt: '2022-09-01T06:00:00.000Z' }),
			'Removed on 1 September 2022 at 08:00.'
		);
	});

	test('writes a redirect, the newest with the last check when it is later', () => {
		assert.equal(
			periodOf(numbered(MOVED, 2), { checkedAt: AAP_CHECKED }),
			'It has redirected since 3 February 2025 at 09:00. Last checked 5 December 2026 at 02:11.'
		);
		assert.equal(
			periodOf(numbered(MOVED, 2), { checkedAt: '2025-02-03T08:00:00.000Z' }),
			'It has redirected since 3 February 2025 at 09:00.'
		);
		assert.equal(
			periodOf(numbered(GONE_THEN_REDIRECT, 3), {
				newer: numbered(GONE_THEN_REDIRECT, 4),
				checkedAt: '2025-03-01T09:00:00.000Z',
			}),
			'It redirected from 14 October 2024 at 10:02 to 1 March 2025 at 10:00.'
		);
	});
});

describe('the Source tab', () => {
	test('labels the period of a version, a removal and a redirect', () => {
		assert.equal(periodLabel(numbered(AAP, 4)), 'In force');
		assert.equal(periodLabel(numbered(TABLE, 3)), 'Not on the site');
		assert.equal(periodLabel(numbered(MOVED, 2)), 'Redirected');
	});

	test('writes the period, and that the newest entry still is in force', () => {
		assert.equal(periodFact(numbered(AAP, 4)), 'From 3 Nov 2026, 16:07. Still on the site.');
		assert.equal(periodFact(numbered(AAP, 3)), 'From 15 Aug 2026, 07:00 to 3 Nov 2026, 16:07');
		assert.equal(periodFact(numbered(TABLE, 3)), 'From 4 Dec 2026, 10:15 to 5 Dec 2026, 08:30');
		assert.equal(periodFact(numbered(MOVED, 2)), 'From 3 Feb 2025, 09:00. Still so.');
		assert.equal(periodFact(numbered(REMOVED, 3)), 'From 1 Sep 2022, 08:00. Still so.');
	});

	test('writes the last check only for the newest version, and only when it is later', () => {
		assert.equal(lastCheckedFact(numbered(AAP, 4), AAP_CHECKED), '5 Dec 2026, 02:11, and found unchanged');
		assert.equal(lastCheckedFact(numbered(LIVE, 2), '2026-12-05T08:14:00.000Z'), undefined);
		assert.equal(lastCheckedFact(numbered(AAP, 3), AAP_CHECKED), undefined);
		assert.equal(lastCheckedFact(numbered(REMOVED, 3), AAP_CHECKED), undefined);
	});

	test('writes why an entry from the history of the CMS was stored', () => {
		assert.equal(whyOf(numbered(AAP, 1)), 'The page was edited and published. Stored from the history of the CMS.');
		assert.equal(whyOf(numbered(AAP, 3)), 'The page was edited and published. Stored from the history of the CMS.');
		assert.equal(
			whyOf(numbered(AAP, 2)),
			'Shared content on the page was changed. Stored from the history of the CMS.'
		);
		assert.equal(
			whyOf(numbered(REMOVED, 3)),
			'The page was unpublished in the CMS. Stored from the history of the CMS.'
		);
		const replayed = entriesOf([
			version(1, '2024-01-01T08:00:00.000Z', { version: { id: 'a' } }),
			version(2, '2024-02-01T08:00:00.000Z', { status: 'gone' }),
			version(3, '2024-03-01T08:00:00.000Z', { version: { id: 'b' } }),
			version(4, '2024-04-01T08:00:00.000Z'),
			version(5, '2024-05-01T08:00:00.000Z', { status: 'redirect', location: 'https://www.nav.no/ny' }),
		]);
		assert.equal(whyOf(numbered(replayed, 3)), 'The page was published again. Stored from the history of the CMS.');
		assert.equal(
			whyOf(numbered(replayed, 4)),
			'The page was edited and published. Stored from the history of the CMS.'
		);
		assert.equal(
			whyOf(numbered(replayed, 5)),
			'The URL redirected to another page. Stored from the history of the CMS.'
		);
	});

	test('writes why an entry that the ingester stored was stored, by its cause and what the site answered', () => {
		const page = (cause: string) => whyOf({ ...numbered(LIVE, 2), cause });

		assert.equal(page('invalidation'), 'The CMS reported a change, and the archive fetched the page from nav.no.');
		assert.equal(page('publish'), 'The CMS reported a change, and the archive fetched the page from nav.no.');
		assert.equal(page('sweep'), 'The nightly check found a change, and the archive fetched the page from nav.no.');
		assert.equal(page('manual'), 'The page was checked by hand, and the archive fetched the page from nav.no.');
		assert.equal(page('ukjent'), 'The page was checked, and the archive fetched the page from nav.no.');
		assert.equal(whyOf(numbered(TABLE, 3)), 'The CMS reported a change, and nav.no answered “not found” for the URL.');
		assert.equal(
			whyOf(numbered(MOVED, 2)),
			'The nightly check found a change, and the URL redirected to another page.'
		);
	});

	test('writes a redirect to the URL of the page itself as a redirect that had no other URL', () => {
		assert.equal(
			whyOf(numbered(TO_ITSELF, 2)),
			'The nightly check found a change, and the URL answered with a redirect that had no other URL.'
		);
		assert.equal(
			whyOf({ ...numbered(TO_ITSELF, 3), cause: 'invalidation' }),
			'The CMS reported a change, and the URL answered with a redirect that had no other URL.'
		);
		assert.equal(
			whyOf({ ...numbered(TO_ITSELF, 2), cause: 'replay' }),
			'The URL answered with a redirect that had no other URL. Stored from the history of the CMS.'
		);
	});

	test('writes the time a version was saved in the CMS, when the archive has it', () => {
		assert.equal(
			savedFact({ version: { id: 'abbee0cd', time: '2026-11-03T15:07:37.045Z' }, files: [] }),
			'Saved 3 Nov 2026, 16:07'
		);
		assert.equal(savedFact({ version: { id: 'abbee0cd' }, files: [] }), undefined);
		assert.equal(savedFact({ files: [] }), undefined);
		assert.equal(savedFact(), undefined);
	});

	test('writes the row of a version without a version in the CMS', () => {
		assert.equal(NO_VERSION, 'Not recorded. A page that is fetched from nav.no does not have the id of its version.');
	});

	test('writes the note under the rows for a version without a version in the CMS, a removal and a redirect', () => {
		const reasons =
			'The three reasons a version is stored: the CMS reported a change, the nightly check found a change, or the version was in the history of the CMS.';
		const noContent =
			'An entry for a removal or a redirect has no content, so it has no checksum and no version in the CMS.';

		assert.equal(sourceNote(numbered(LIVE, 2)), reasons);
		assert.equal(sourceNote(numbered(AAP, 4)), undefined);
		assert.equal(sourceNote(numbered(TABLE, 3)), noContent);
		assert.equal(sourceNote(numbered(MOVED, 2)), noContent);
	});
});

describe('screen 5', () => {
	test('writes how long a removal lasted, and which versions the archive has around it', () => {
		const removal = numbered(TABLE, 3);

		assert.equal(
			notFoundText(removal, pagesAround(TABLE, removal)),
			'For 22 hours the URL answered “not found”. The archive has the page as it was before it was removed, and as it was when it was published again.'
		);
		assert.equal(
			notFoundText(removal, { after: numbered(TABLE, 4) }),
			'For 22 hours the URL answered “not found”. The archive has the page as it was when it was published again.'
		);
		assert.equal(notFoundText(removal, {}), 'For 22 hours the URL answered “not found”.');
	});

	test('writes the newest removal', () => {
		const removal = numbered(REMOVED, 3);

		assert.equal(
			notFoundText(removal, pagesAround(REMOVED, removal)),
			'The URL has answered “not found” since then. The archive has the page as it was before it was removed.'
		);
	});

	test('writes when a version next to a removal was in force', () => {
		assert.equal(inForceShort(numbered(TABLE, 2)), 'In force 3 Jun 2021 – 4 Dec 2026');
		assert.equal(inForceShort(numbered(TABLE, 4)), 'In force since 5 Dec 2026');
	});

	test('writes the heading of the newest redirect and of an older one', () => {
		assert.equal(redirectHeading(numbered(MOVED, 2)), 'The URL redirects to');
		assert.equal(redirectHeading(numbered(GONE_THEN_REDIRECT, 3)), 'The URL redirected to');
	});

	test('writes the heading of a redirect to the URL of the page itself, newest and older, without a URL', () => {
		const SELF = entriesOf([
			version(1, '2024-01-01T08:00:00.000Z'),
			version(2, '2024-02-01T08:00:00.000Z', { status: 'redirect', location: 'https://www.nav.no/side' }),
			version(3, '2024-03-01T08:00:00.000Z', { status: 'redirect' }),
		]);

		assert.equal(selfRedirectHeading(numbered(SELF, 3)), 'Redirects, but not to another URL');
		assert.equal(selfRedirectHeading(numbered(SELF, 2)), 'Redirected, but not to another URL');
		assert.equal(
			SELF_REDIRECT_TEXT,
			'The site answered with a redirect that had no other URL than this one, so there is no other page to open.'
		);
	});

	test('writes whether the archive has the page that the URL redirected to', () => {
		assert.equal(
			redirectText(true, '2026-12-05'),
			'The page that visitors were sent to has a history of its own in the archive.'
		);
		assert.equal(redirectText(false, '2026-12-05'), 'The archive has no page that had that URL on 5 December 2026.');
		assert.equal(openTargetText('2026-12-05'), 'Open that page as it was on 5 December 2026');
	});
});

describe('the Files tab and the Linked from tab', () => {
	test('writes the kind and the size of a file', () => {
		assert.equal(fileFacts({ name: 'tall.pdf', size: 48213 }), 'PDF · 48 kB');
		assert.equal(fileFacts({ name: 'tall.xlsx', size: 45 }), 'Excel · 45 bytes');
	});

	test('writes why a PDF that is too large has no preview, with its size', () => {
		assert.equal(tooLargeToPreview(31_200_000), 'Too large to preview here (31.2 MB). Download it to open it.');
		assert.equal(tooLargeToPreview(25_000_001), 'Too large to preview here (25.0 MB). Download it to open it.');
	});

	test('writes the title of the frame of a preview', () => {
		assert.equal(previewTitle('201908-mottakere.pdf (pdf)'), 'Preview of 201908-mottakere.pdf (pdf)');
	});

	test('writes the first line of the Linked from tab', () => {
		assert.equal(linkedIntro(2, '2026-11-27'), 'Pages that linked to this page on 27 November 2026.');
		assert.equal(linkedIntro(0, '2026-11-27'), 'No page in the archive linked to this page on 27 November 2026.');
	});

	test('writes how many of the linking pages are shown, when it is not all', () => {
		assert.equal(linkedShownOf(100, 312), 'The first 100 of 312 pages are shown.');
		assert.equal(linkedShownOf(12, 12), undefined);
	});

	test('writes since when a page has linked here, and whether with breaks', () => {
		assert.equal(
			linkedSince({ since: '2021-05-10T11:03:55.468Z', unbroken: true }),
			'Has linked here since 10 May 2021'
		);
		assert.equal(
			linkedSince({ since: '2020-08-14T12:19:09.859Z', unbroken: false }),
			'Has linked here, with breaks, since 14 Aug 2020'
		);
	});
});

const LINK = 'https://cms-arkiv.example/page/aaaa:no/2026-11-03T15:07:37Z';

// The lines of a reference from the line of its period: the period, the link and the cause
const middleOf = (reference: string) => reference.split('\n').slice(3);

// The last line of the reference of the newest entry of `LIVE`, with another cause
const causeOf = (cause: string) =>
	referenceOf({ name: 'A', entry: { ...numbered(LIVE, 2), cause }, checkedAt: AAP_CHECKED, link: LINK })
		.split('\n')
		.at(-1);

describe('referenceOf', () => {
	test('writes the reference of the newest version of /aap', () => {
		assert.equal(
			referenceOf({
				name: 'Arbeidsavklaringspenger (AAP) - nav.no',
				entry: numbered(AAP, 4),
				hash: '1:d3f17eaeba61da67510637d10ea166ec6db63c8f06aa65859b7a7c79e1c59b76',
				checkedAt: AAP_CHECKED,
				link: LINK,
			}),
			[
				'Arbeidsavklaringspenger (AAP)',
				'https://www.nav.no/aap',
				'',
				'In force from 3 November 2026 at 16:07 (Norwegian time). Still on the site when it was last checked, 5 December 2026 at 02:11.',
				'',
				'Archived version:',
				LINK,
				'',
				'Stored from the history of the CMS.',
				'Checksum of the content:',
				'1:d3f17eaeba61da67510637d10ea166ec6db63c8f06aa65859b7a7c79e1c59b76',
			].join('\n')
		);
	});

	test('writes an older version, and the newest that was not checked since', () => {
		assert.deepEqual(
			middleOf(referenceOf({ name: 'A', entry: numbered(AAP, 3), checkedAt: AAP_CHECKED, link: LINK })),
			[
				'In force from 15 August 2026 at 07:00 to 3 November 2026 at 16:07 (Norwegian time).',
				'',
				'Archived version:',
				LINK,
				'',
				'Stored from the history of the CMS.',
			]
		);
		assert.equal(
			middleOf(
				referenceOf({ name: 'A', entry: numbered(LIVE, 2), checkedAt: '2026-12-05T08:14:00.000Z', link: LINK })
			)[0],
			'In force from 5 December 2026 at 09:14 (Norwegian time). Still on the site.'
		);
	});

	test('writes a removal, without a checksum', () => {
		assert.deepEqual(
			middleOf(
				referenceOf({
					name: 'Tabell',
					entry: numbered(TABLE, 3),
					hash: '1:t2',
					checkedAt: '2026-12-05T07:30:00.000Z',
					link: LINK,
				})
			),
			[
				'Not on nav.no from 4 December 2026 at 10:15 to 5 December 2026 at 08:30 (Norwegian time).',
				'',
				'Archived entry:',
				LINK,
				'',
				'Stored when the CMS reported a change.',
			]
		);
	});

	test('writes the newest removal, and that it still was so at a later check', () => {
		const removal = numbered(REMOVED, 3);

		assert.equal(
			middleOf(referenceOf({ name: 'A', entry: removal, checkedAt: '2022-09-01T06:00:00.000Z', link: LINK }))[0],
			'Not on nav.no from 1 September 2022 at 08:00 (Norwegian time).'
		);
		assert.equal(
			middleOf(referenceOf({ name: 'A', entry: removal, checkedAt: AAP_CHECKED, link: LINK }))[0],
			'Not on nav.no from 1 September 2022 at 08:00 (Norwegian time). Still so when it was last checked, 5 December 2026 at 02:11.'
		);
	});

	test('writes a redirect with the URL it went to', () => {
		assert.equal(
			middleOf(
				referenceOf({
					name: 'A',
					entry: numbered(GONE_THEN_REDIRECT, 3),
					checkedAt: '2025-03-01T09:00:00.000Z',
					link: LINK,
				})
			)[0],
			'Redirected to https://www.nav.no/ny from 14 October 2024 at 10:02 to 1 March 2025 at 10:00 (Norwegian time).'
		);
		assert.equal(
			middleOf(
				referenceOf({ name: 'A', entry: numbered(MOVED, 2), checkedAt: '2025-02-03T08:00:00.000Z', link: LINK })
			)[0],
			'Has redirected to https://www.nav.no/hjelpemidler/nn since 3 February 2025 at 09:00 (Norwegian time).'
		);
		assert.equal(
			middleOf(referenceOf({ name: 'A', entry: numbered(MOVED, 2), checkedAt: AAP_CHECKED, link: LINK }))[0],
			'Has redirected to https://www.nav.no/hjelpemidler/nn since 3 February 2025 at 09:00 (Norwegian time). Still so when it was last checked, 5 December 2026 at 02:11.'
		);
	});

	test('writes a redirect to the URL of the page itself without a URL', () => {
		const toItself = entriesOf([
			version(1, '2024-04-01T09:00:00.000Z'),
			version(2, '2024-05-01T09:00:00.000Z', { status: 'redirect', cause: 'sweep' }),
			version(3, '2024-06-01T09:00:00.000Z', {
				status: 'redirect',
				cause: 'sweep',
				location: 'https://www.nav.no/side',
			}),
		]);
		const periodOfEntry = (number: number, checkedAt: string) =>
			middleOf(referenceOf({ name: 'A', entry: numbered(toItself, number), checkedAt, link: LINK }))[0];

		assert.equal(
			periodOfEntry(2, '2024-06-01T09:00:00.000Z'),
			'Redirected, but not to another URL, from 1 May 2024 at 11:00 to 1 June 2024 at 11:00 (Norwegian time).'
		);
		assert.equal(
			periodOfEntry(3, '2024-06-01T09:00:00.000Z'),
			'Has redirected, but not to another URL, since 1 June 2024 at 11:00 (Norwegian time).'
		);
		assert.equal(
			periodOfEntry(3, AAP_CHECKED),
			'Has redirected, but not to another URL, since 1 June 2024 at 11:00 (Norwegian time). Still so when it was last checked, 5 December 2026 at 02:11.'
		);
	});

	test('writes why the entry was stored, by its cause', () => {
		assert.equal(causeOf('invalidation'), 'Stored when the CMS reported a change.');
		assert.equal(causeOf('publish'), 'Stored when the CMS reported a change.');
		assert.equal(causeOf('sweep'), 'Stored by the nightly check.');
		assert.equal(causeOf('manual'), 'Stored by hand.');
	});

	test('ends with the link for a cause it does not know and no checksum', () => {
		const reference = referenceOf({
			name: 'A',
			entry: { ...numbered(LIVE, 2), cause: 'ukjent' },
			checkedAt: AAP_CHECKED,
			link: LINK,
		});

		assert.equal(reference.split('\n').at(-1), LINK);
	});

	test('writes the checksum of a version without a cause it knows', () => {
		const reference = referenceOf({
			name: 'A',
			entry: { ...numbered(LIVE, 2), cause: 'ukjent' },
			hash: '1:abc',
			checkedAt: AAP_CHECKED,
			link: LINK,
		});

		assert.deepEqual(reference.split('\n').slice(-4), [LINK, '', 'Checksum of the content:', '1:abc']);
	});
});

describe('the year count, the note of the reference, the titles and the missing snapshot', () => {
	test('writes the count of a year, and for the oldest year the day of its first entry', () => {
		const years = yearsOf(AAP);
		const [newest, oldest] = [years[0], years.at(-1)!];

		assert.equal(yearCount(newest.entries, AAP, false), '2 versions');
		assert.equal(yearCount(oldest.entries, AAP, true), '2 versions, the first on 10 May');
		assert.equal(yearCount(numberedYear(TABLE, 2026), TABLE, false), '2 entries');
		assert.equal(yearCount([], AAP, true), '0 versions');
	});

	test('writes the note of the reference of a version and of another entry', () => {
		assert.equal(
			referenceNote(true),
			'Plain text, to paste into a case or an e-mail. The link opens this version again, also after the page has changed.'
		);
		assert.equal(
			referenceNote(false),
			'Plain text, to paste into a case or an e-mail. The link opens this entry again, also after the page has changed.'
		);
	});

	test('writes the title of the browser tab for an entry, in Norwegian time', () => {
		assert.equal(
			entryTabTitle('Arbeidsavklaringspenger (AAP)', '2026-11-03T15:07:37.045Z'),
			'Arbeidsavklaringspenger (AAP), 3 Nov 2026, 16:07 · CMS archive'
		);
		assert.equal(tabTitle('Not in the archive'), 'Not in the archive · CMS archive');
	});

	test('writes the title of an entry that could not be loaded, by its status', () => {
		assert.equal(entryProblemTitle(404), 'Not in the archive');
		assert.equal(entryProblemTitle(500), 'The version could not be read');
		assert.equal(entryProblemTitle(502), 'The version could not be read');
	});

	test('writes that the history lists a version whose snapshot the archive did not return', () => {
		assert.equal(NO_SNAPSHOT, 'The history lists this version, and the archive returned no snapshot for it.');
	});
});

describe('the export as PDF', () => {
	const HASH = '1:650cff7ced511e81bb7abe988419b0e99fffd5b6269432be08a94de047238029';

	test('writes the first line of the PDF of the newest version of /aap', () => {
		assert.equal(
			exportLine({
				name: 'Arbeidsavklaringspenger (AAP) - nav.no',
				entry: numbered(AAP, 4),
				hash: HASH,
				checkedAt: AAP_CHECKED,
			}),
			'Arbeidsavklaringspenger (AAP) · https://www.nav.no/aap · In force from 3 November 2026 at 16:07 (Norwegian time). ' +
				`Still on the site when it was last checked, 5 December 2026 at 02:11. · Checksum of the content: ${HASH}`
		);
	});

	test('writes the first line of an older version, and of the newest that was not checked since', () => {
		assert.equal(
			exportLine({ name: 'AAP - nav.no', entry: numbered(AAP, 3), hash: HASH, checkedAt: AAP_CHECKED }),
			'AAP · https://www.nav.no/aap · In force from 15 August 2026 at 07:00 to 3 November 2026 at 16:07 (Norwegian time). ' +
				`· Checksum of the content: ${HASH}`
		);
		assert.equal(
			exportLine({ name: 'Side', entry: numbered(LIVE, 2), hash: HASH, checkedAt: '2026-12-05T08:14:00.000Z' }),
			'Side · https://www.nav.no/side · In force from 5 December 2026 at 09:14 (Norwegian time). Still on the site. ' +
				`· Checksum of the content: ${HASH}`
		);
	});

	test('leaves out the checksum and the title when the archive has none', () => {
		assert.equal(
			exportLine({ name: '', entry: numbered(AAP, 3), checkedAt: AAP_CHECKED }),
			'https://www.nav.no/aap · In force from 15 August 2026 at 07:00 to 3 November 2026 at 16:07 (Norwegian time).'
		);
	});

	test('writes the note of the box This version', () => {
		assert.equal(exportNote(numbered(AAP, 4)), 'In force from 3 November 2026 at 16:07, and still on the site');
		assert.equal(exportNote(numbered(AAP, 3)), 'In force from 15 August 2026 at 07:00 to 3 November 2026 at 16:07');
	});

	test('writes the line when the PDF is made, with the name of the file', () => {
		assert.equal(
			exportMade('aap_2026-11-03_1607.pdf'),
			'The PDF is made. Your browser saves it as aap_2026-11-03_1607.pdf.'
		);
	});

	test('writes why the PDF could not be made, for each reason', () => {
		assert.equal(
			exportFailed('answered', 45_000),
			'The PDF could not be made: the PDF service answered with an error. Try again in a minute.'
		);
		assert.equal(
			exportFailed('unreachable', 45_000),
			'The PDF could not be made: the PDF service did not answer. Try again in a minute.'
		);
		assert.equal(exportFailed('timeout', 45_000), 'The PDF could not be made in 45 seconds. Try again in a minute.');
		assert.equal(exportFailed('timeout', 50), 'The PDF could not be made in 50 milliseconds. Try again in a minute.');
	});

	test('has the fixed texts of the button, the dialog and the route', () => {
		assert.deepEqual(EXPORT_TEXT, {
			button: 'Export as PDF',
			offForEntry: 'A removal or a redirect has no page to export.',
			notSetUp: 'PDF export is not set up in this copy of the viewer.',
			noPage: 'The archive has no page in this version to export.',
			close: 'Close',
			thisVersion: 'This version',
			listHeading: 'The PDF has',
			list: [
				'all the text, with every section that can be opened shown open',
				'a first line with the title, the URL, the period it was in force and the checksum',
				'a marked place where the page had an image or a video',
			],
			pdfa: 'Make it PDF/A, the format for long-term storage',
			fileName: 'The file will be named',
			cancel: 'Cancel',
			submit: 'Export PDF',
			making: 'Making the PDF. It can take up to half a minute.',
			unreachable: 'The viewer could not be reached. Check the connection, and try again.',
		});
	});
});
