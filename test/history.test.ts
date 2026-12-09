// node:test's test() returns a promise the runner tracks itself
/* oxlint-disable typescript/no-floating-promises */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { type Entry, entriesOf, type Snapshot, type Version } from '@navikt/navno-archive-client';
import {
	dateInNorway,
	dateOf,
	dateTime,
	dayAndMonth,
	duration,
	fieldDate,
	fileTime,
	longDate,
	longDateTime,
	monthAndYear,
	shortDate,
	sizeOf,
	yearOf,
} from '#lib/format.ts';
import {
	detailsOf,
	isYearOpen,
	neighboursOf,
	noEntryMessage,
	pagesAround,
	redirectsToItself,
	shownDate,
	type YearChoices,
	yearChoicesAfterShown,
	yearChoicesAfterToggle,
	yearsOf,
} from '#lib/history.ts';
import {
	contentIdOf,
	documentHref,
	exportHref,
	fileHref,
	isExportOpen,
	openedFileOf,
	pageHref,
	segmentOf,
	tabOf,
	withExport,
	withFile,
	withoutExport,
	withoutFile,
	withoutScheme,
} from '#lib/links.ts';
import { pageNameOf } from '#lib/pageName.ts';

const KEY = 'baf59cae-6de9-48fb-b8fb-4d873a275112:no';

const version = (number: number, capturedAt: string, fields: Partial<Version> = {}): Version => ({
	key: KEY,
	number,
	status: 'page',
	capturedAt,
	cause: 'replay',
	url: 'https://www.nav.no/aap',
	...fields,
});

// A page that was edited, got a change to shared content, was edited twice on the same day, was removed, was found
// on the site again by the app, was changed on the site, and then started to redirect
const VERSIONS = [
	version(1, '2023-01-10T08:00:00.000Z', { version: { id: 'a' }, hash: '1:a', lang: 'no', type: 'no.nav.navno:x' }),
	version(2, '2023-02-01T08:00:00.000Z', { version: { id: 'a' }, hash: '1:b' }),
	version(3, '2023-06-01T07:00:00.000Z', { version: { id: 'b' }, hash: '1:c' }),
	version(4, '2023-06-01T12:00:00.000Z', { version: { id: 'c' }, hash: '1:d' }),
	version(5, '2023-12-31T23:30:00.000Z', { status: 'gone', cause: 'sweep' }),
	version(6, '2024-03-01T09:00:00.000Z', { cause: 'invalidation', hash: '1:e' }),
	version(7, '2024-03-10T09:00:00.000Z', { cause: 'invalidation', hash: '1:f' }),
	version(8, '2024-04-01T09:00:00.000Z', { status: 'redirect', cause: 'sweep', location: 'https://www.nav.no/ny' }),
];

describe('shownEntry', () => {
	test('writes why nothing was found', () => {
		assert.equal(
			noEntryMessage({ time: '14' }),
			'The link does not end with a time. A link to a version ends with a time such as 2026-11-03T15:07:37Z.'
		);
		assert.equal(
			noEntryMessage({ time: '2021-01-01T00:00:00Z' }),
			'The archive has nothing of this page from 1 January 2021 at 01:00 or earlier.'
		);
		assert.equal(
			noEntryMessage({ time: '2021-01-01T00:00:00Z', on: '2020-01-01' }),
			'The archive has nothing of this page from 1 January 2021 at 01:00 or earlier.'
		);
		assert.equal(
			noEntryMessage({ on: '2021-01-01' }),
			'The archive has nothing of this page from 1 January 2021 or earlier.'
		);
		assert.equal(noEntryMessage({}), 'The archive has no version of this page.');
	});
});

describe('neighboursOf and yearsOf', () => {
	const entries = entriesOf(VERSIONS);
	const entry = (number: number) => {
		const found = entries.find((other) => other.number === number);
		assert.ok(found);
		return found;
	};

	test('returns the entry before and the entry after in time', () => {
		const { older, newer } = neighboursOf(entries, entry(4));

		assert.equal(older?.number, 3);
		assert.equal(newer?.number, 5);
	});

	test('returns no older entry for the first, and no newer entry for the last', () => {
		assert.deepEqual(Object.keys(neighboursOf(entries, entry(1))), ['newer']);
		assert.deepEqual(Object.keys(neighboursOf(entries, entry(8))), ['older']);
	});

	test('groups the entries by the year in Norway, the newest year first', () => {
		assert.deepEqual(
			yearsOf(entries).map(({ year, entries: inYear }) => [year, inYear.map((other) => other.number)]),
			[
				[2024, [8, 7, 6, 5]],
				[2023, [4, 3, 2, 1]],
			]
		);
	});
});

describe('redirectsToItself', () => {
	const entries = entriesOf([
		version(1, '2024-01-01T08:00:00.000Z'),
		version(2, '2024-02-01T08:00:00.000Z', { status: 'redirect', location: 'https://www.nav.no/annen' }),
		version(3, '2024-03-01T08:00:00.000Z', { status: 'redirect', location: 'https://www.nav.no/aap' }),
		version(4, '2024-04-01T08:00:00.000Z', { status: 'redirect' }),
		version(5, '2024-05-01T08:00:00.000Z', { status: 'redirect', location: 'https://www.nav.no/aap?x=1' }),
		version(6, '2024-06-01T08:00:00.000Z', { status: 'gone' }),
	]);
	const entry = (number: number) => entries.find((other) => other.number === number)!;

	test('tells a redirect to the URL of the page itself, with or without a location, from one to another URL', () => {
		assert.equal(entry(1).url, 'https://www.nav.no/aap');
		assert.deepEqual(
			[1, 2, 3, 4, 5, 6].map((number) => redirectsToItself(entry(number))),
			[false, false, true, true, false, false]
		);
	});
});

// The history of /aap in the browser: the years 2026, 2025 and 2024, the newest first. `show()` is another entry
// shown, and `click()` the user's click on a year. Each time the years are drawn again, the browser reports a
// `toggle` event for each year whose `open` changed, as it does for a change that the page makes.
const yearsInBrowser = (shownYear: number | undefined) => {
	const years = [2026, 2025, 2024];
	const state = { choices: {} as YearChoices, shownYear, newestYear: years[0] };
	let open = years.map((year) => isYearOpen(year, state));
	const draw = () => {
		const next = years.map((year) => isYearOpen(year, state));
		for (const [index, year] of years.entries()) {
			if (next[index] !== open[index]) state.choices = yearChoicesAfterToggle(year, next[index], state);
		}
		open = next;
	};
	return {
		show: (year: number | undefined) => {
			state.shownYear = year;
			state.choices = yearChoicesAfterShown(state.choices, year);
			draw();
		},
		click: (year: number) => {
			const index = years.indexOf(year);
			open[index] = !open[index];
			state.choices = yearChoicesAfterToggle(year, open[index], state);
			draw();
		},
		openYears: () => years.filter((_, index) => open[index]),
	};
};

describe('the years of the history that are open', () => {
	test('opens the year of the entry that is shown, and closes the year it opened before', () => {
		const years = yearsInBrowser(2026);
		assert.deepEqual(years.openYears(), [2026]);

		years.show(2025);
		assert.deepEqual(years.openYears(), [2025]);
		// Newer, back to the newest entry: the change that the page made to 2025 and 2026 is not the user's
		years.show(2026);
		assert.deepEqual(years.openYears(), [2026]);
	});

	test('opens the year of the entry after a date in another year and then Today', () => {
		const years = yearsInBrowser(2026);

		years.show(2024);
		years.show(2026);

		assert.deepEqual(years.openYears(), [2026]);
	});

	test('keeps a year that the user opened open, also when an entry in it is shown and then one in another year', () => {
		const years = yearsInBrowser(2026);

		years.click(2024);
		assert.deepEqual(years.openYears(), [2026, 2024]);
		years.show(2024);
		years.show(2025);

		assert.deepEqual(years.openYears(), [2025, 2024]);
	});

	test('keeps a year that the user closed closed until an entry in it is shown again', () => {
		const years = yearsInBrowser(2026);

		years.click(2026);
		assert.deepEqual(years.openYears(), []);
		years.show(2025);
		assert.deepEqual(years.openYears(), [2025]);
		years.show(2026);

		assert.deepEqual(years.openYears(), [2026]);
	});

	test('opens the year of the entry again when the user closed it and another entry in the same year is shown', () => {
		const years = yearsInBrowser(2026);

		years.click(2026);
		years.show(2026);

		assert.deepEqual(years.openYears(), [2026]);
	});

	test('opens the newest year when no entry is shown', () => {
		const years = yearsInBrowser(undefined);

		assert.deepEqual(years.openYears(), [2026]);
		years.show(undefined);
		assert.deepEqual(years.openYears(), [2026]);
	});

	test('decides a year by the choice of the user before the year of the entry', () => {
		assert.equal(isYearOpen(2025, { choices: {}, shownYear: 2025, newestYear: 2026 }), true);
		assert.equal(isYearOpen(2026, { choices: {}, shownYear: 2025, newestYear: 2026 }), false);
		assert.equal(isYearOpen(2025, { choices: { 2025: false }, shownYear: 2025, newestYear: 2026 }), false);
		assert.equal(isYearOpen(2024, { choices: { 2024: true }, shownYear: 2025, newestYear: 2026 }), true);
		assert.equal(isYearOpen(2026, { choices: {}, shownYear: undefined, newestYear: 2026 }), true);
	});

	test('records only a change that differs from what the year would be, and returns the same choices otherwise', () => {
		const choices = { 2024: true };
		const state = { choices, shownYear: 2025, newestYear: 2026 };

		assert.equal(yearChoicesAfterToggle(2025, true, state), choices);
		assert.equal(yearChoicesAfterToggle(2024, true, state), choices);
		assert.deepEqual(yearChoicesAfterToggle(2025, false, state), { 2024: true, 2025: false });
		assert.deepEqual(yearChoicesAfterToggle(2026, true, state), { 2024: true, 2026: true });
	});

	test('forgets that the user closed the year of the entry that is shown, and keeps the rest', () => {
		assert.deepEqual(yearChoicesAfterShown({ 2026: false, 2024: true }, 2026), { 2024: true });
		assert.deepEqual(yearChoicesAfterShown({ 2026: false, 2024: true }, 2024), { 2026: false, 2024: true });
		assert.deepEqual(yearChoicesAfterShown({ 2026: false }, undefined), { 2026: false });
	});
});

describe('pagesAround', () => {
	// Two versions, a redirect and a removal, and two versions
	const entries = entriesOf([
		version(1, '2023-01-10T08:00:00.000Z'),
		version(2, '2023-02-01T08:00:00.000Z'),
		version(3, '2023-03-01T08:00:00.000Z', { status: 'redirect' }),
		version(4, '2023-04-01T08:00:00.000Z', { status: 'gone' }),
		version(5, '2023-05-01T08:00:00.000Z'),
		version(6, '2023-06-01T08:00:00.000Z'),
	]);
	const numbersAround = (number: number) => {
		const entry = entries.find((other) => other.number === number);
		assert.ok(entry);
		const { before, after } = pagesAround(entries, entry);
		return { before: before?.number, after: after?.number };
	};

	test('returns the nearest version on each side, and passes over a redirect and a removal next to the entry', () => {
		assert.deepEqual(numbersAround(4), { before: 2, after: 5 });
		assert.deepEqual(numbersAround(3), { before: 2, after: 5 });
	});

	test('returns no version where there is none', () => {
		assert.deepEqual(Object.keys(pagesAround(entries, entries.at(-1) as Entry)), ['after']);
		assert.deepEqual(Object.keys(pagesAround(entries, entries[0])), ['before']);
	});

	test('returns the next version of a version', () => {
		assert.deepEqual(numbersAround(5), { before: 2, after: 6 });
	});
});

describe('shownDate', () => {
	const entries = entriesOf([version(1, '2026-08-15T05:00:00.000Z'), version(2, '2026-11-03T15:07:37.045Z')]);
	const [newest, older] = entries as [Entry, Entry];
	const checkedAt = '2026-12-05T01:11:00.000Z';
	const today = '2026-12-07';

	test('returns the date that was asked for', () => {
		assert.equal(shownDate(newest, { on: '2026-11-27', checkedAt, today }), '2026-11-27');
		assert.equal(shownDate(older, { on: '2026-09-01', checkedAt, today }), '2026-09-01');
	});

	test('returns today for a date after today', () => {
		assert.equal(shownDate(newest, { on: '2030-01-01', checkedAt, today }), '2026-12-07');
		assert.equal(shownDate(newest, { on: '2026-12-08', checkedAt, today }), '2026-12-07');
		assert.equal(shownDate(newest, { on: today, checkedAt, today }), today);
	});

	test('returns the date in Norway of the last check for the newest entry', () => {
		assert.equal(shownDate(newest, { checkedAt, today }), '2026-12-05');
		assert.equal(shownDate(newest, { checkedAt: '2026-12-04T23:30:00.000Z', today }), '2026-12-05');
	});

	test('returns the date in Norway of an older entry', () => {
		assert.equal(shownDate(older, { checkedAt, today }), '2026-08-15');
		const atMidnight = entriesOf([version(1, '2023-12-31T23:30:00.000Z'), version(2, '2024-02-01T08:00:00.000Z')]);
		assert.equal(shownDate(atMidnight[1], { checkedAt, today }), '2024-01-01');
	});
});

describe('detailsOf', () => {
	test('picks what the side panel shows, and leaves out the content and what the entry has', () => {
		const snapshot: Snapshot = {
			...version(2, '2023-02-01T08:00:00.000Z'),
			title: 'Arbeidsavklaringspenger (AAP) - nav.no',
			hash: '1:abc',
			version: { id: 'a', time: '2023-01-10T08:00:00.000Z' },
			html: '<main><p>Innhold</p></main>',
			files: [{ url: 'https://www.nav.no/tall.pdf', name: 'tall.pdf', text: 'Tall (pdf)' }],
		};

		assert.deepEqual(detailsOf(snapshot), {
			title: 'Arbeidsavklaringspenger (AAP) - nav.no',
			version: { id: 'a', time: '2023-01-10T08:00:00.000Z' },
			hash: '1:abc',
			files: [{ url: 'https://www.nav.no/tall.pdf', name: 'tall.pdf', text: 'Tall (pdf)' }],
		});
	});

	test('gives a snapshot that is not a page no title, no version, no checksum and no files', () => {
		assert.deepEqual(detailsOf(version(5, '2023-12-31T23:30:00.000Z', { status: 'gone' })), { files: [] });
	});
});

describe('format', () => {
	test('writes the date and the time of day in Norway for the name of a file', () => {
		assert.equal(fileTime('2026-11-03T15:07:37.045Z'), '2026-11-03_1607');
		assert.equal(fileTime('2026-06-30T22:30:00.000Z'), '2026-07-01_0030');
		assert.equal(fileTime('2026-01-15T08:05:59.999Z'), '2026-01-15_0905');
	});

	test('writes a time in Norwegian time, in winter and in summer', () => {
		assert.equal(dateTime('2023-12-14T08:02:00.000Z'), '14 Dec 2023, 09:02');
		assert.equal(dateTime('2023-06-01T07:00:00.000Z'), '1 Jun 2023, 09:00');
		assert.equal(longDateTime('2026-11-03T15:07:37.045Z'), '3 November 2026 at 16:07');
		assert.equal(longDateTime('2023-06-01T07:00:00.000Z'), '1 June 2023 at 09:00');
	});

	test('writes a date from a URL as a field for a date has it, and leaves anything else as it is', () => {
		assert.equal(fieldDate('2026-11-27'), '27.11.2026');
		assert.equal(fieldDate('2021-06-01'), '01.06.2021');
		assert.equal(fieldDate('i dag'), 'i dag');
		assert.equal(fieldDate('27.11.2026'), '27.11.2026');
		assert.equal(fieldDate('2026-02-30'), '2026-02-30');
		assert.equal(fieldDate(''), '');
	});

	test('writes a date from a URL in full, and leaves anything else as it is', () => {
		assert.equal(longDate('2026-11-27'), '27 November 2026');
		assert.equal(longDate('i går'), 'i går');
	});

	test('returns the year and the date in Norway', () => {
		assert.equal(yearOf('2023-12-31T23:30:00.000Z'), 2024);
		assert.equal(dateInNorway(Date.parse('2026-12-05T23:30:00.000Z')), '2026-12-06');
		assert.equal(dateInNorway(Date.parse('2026-03-05T12:00:00.000Z')), '2026-03-05');
	});

	test('writes how long it is between two times', () => {
		assert.equal(duration('2023-11-22T08:00:00.000Z', '2023-12-14T08:02:00.000Z'), '22 days');
		assert.equal(duration('2023-12-14T08:02:00.000Z', '2023-12-14T13:10:00.000Z'), '5 hours');
		assert.equal(duration('2023-12-14T08:02:00.000Z', '2023-12-14T09:10:00.000Z'), '1 hour');
		assert.equal(duration('2023-12-14T08:02:00.000Z', '2023-12-14T08:10:00.000Z'), 'under an hour');
	});

	test('writes under two days in hours, and rounds the hours and the days', () => {
		assert.equal(duration('2023-12-14T08:00:00.000Z', '2023-12-15T14:00:00.000Z'), '30 hours');
		assert.equal(duration('2023-12-14T08:00:00.000Z', '2023-12-16T08:00:00.000Z'), '2 days');
		assert.equal(duration('2023-12-14T08:00:00.000Z', '2023-12-14T13:40:00.000Z'), '6 hours');
		assert.equal(duration('2023-12-14T08:00:00.000Z', '2023-12-17T02:00:00.000Z'), '3 days');
	});

	test('reads a date written as dd.mm.yyyy, and as yyyy-mm-dd', () => {
		assert.equal(dateOf('27.11.2026'), '2026-11-27');
		assert.equal(dateOf(' 27.11.2026 '), '2026-11-27');
		assert.equal(dateOf('1.3.2020'), '2020-03-01');
		assert.equal(dateOf('2026-11-27'), '2026-11-27');
		assert.equal(dateOf('29.02.2024'), '2024-02-29');
	});

	test('has no date for a typed date with something before it or after it', () => {
		assert.equal(dateOf('x27.11.2026'), undefined);
		assert.equal(dateOf('27.11.2026x'), undefined);
	});

	test("has no date for a day that the month doesn't have, and for another form", () => {
		for (const typed of ['30.02.2023', '2026-13-01', '27/11/2026', '27.11.26', '', '2026-11-27T00:00', 'i går']) {
			assert.equal(dateOf(typed), undefined, typed);
		}
	});

	test('writes a short date in Norway, also around midnight and the new year', () => {
		assert.equal(shortDate('2025-02-03T08:00:00.000Z'), '3 Feb 2025');
		assert.equal(shortDate('2023-12-31T23:30:00.000Z'), '1 Jan 2024');
		assert.equal(shortDate('2023-12-31T22:59:59.999Z'), '31 Dec 2023');
		assert.equal(shortDate('2023-06-01T22:30:00.000Z'), '2 Jun 2023');
	});

	test('writes the month and the year in Norway, with the month in full', () => {
		assert.equal(monthAndYear('2021-05-10T11:03:55.468Z'), 'May 2021');
		assert.equal(monthAndYear('2023-12-31T23:30:00.000Z'), 'January 2024');
		assert.equal(monthAndYear('2023-12-31T22:59:59.999Z'), 'December 2023');
	});

	test('writes the day and the month in Norway, with the month in full', () => {
		assert.equal(dayAndMonth('2021-05-10T11:03:55.468Z'), '10 May');
		assert.equal(dayAndMonth('2023-12-31T23:30:00.000Z'), '1 January');
		assert.equal(dayAndMonth('2023-03-07T23:00:00.000Z'), '8 March');
	});

	test('writes the size of a file in units of 1000', () => {
		assert.equal(sizeOf(0), '0 bytes');
		assert.equal(sizeOf(1), '1 byte');
		assert.equal(sizeOf(100), '100 bytes');
		assert.equal(sizeOf(999), '999 bytes');
		assert.equal(sizeOf(1000), '1 kB');
		assert.equal(sizeOf(48213), '48 kB');
		assert.equal(sizeOf(999499), '999 kB');
		assert.equal(sizeOf(999500), '1.0 MB');
		assert.equal(sizeOf(1289748), '1.3 MB');
		assert.equal(sizeOf(999949999), '999.9 MB');
		assert.equal(sizeOf(999950000), '1.0 GB');
		assert.equal(sizeOf(2_345_678_901), '2.3 GB');
	});
});

describe('pageNameOf', () => {
	test('leaves out the name of the site, which a title on nav.no ends with', () => {
		assert.equal(pageNameOf('Arbeidsavklaringspenger (AAP) - nav.no'), 'Arbeidsavklaringspenger (AAP)');
		assert.equal(pageNameOf('Kontakt oss'), 'Kontakt oss');
	});

	test('leaves the name of the site alone where the title does not end with it', () => {
		assert.equal(pageNameOf('Nytt - nav.no i tall - nav.no'), 'Nytt - nav.no i tall');
	});
});

describe('links', () => {
	test('writes the URL of a page, of an entry, of a date and of a tab', () => {
		assert.equal(pageHref(KEY), `/page/${KEY}`);
		assert.equal(
			pageHref(KEY, { time: '2026-11-03T15:07:37Z', tab: 'linked' }),
			`/page/${KEY}/2026-11-03T15:07:37Z?tab=linked`
		);
		assert.equal(
			pageHref(KEY, { time: '2026-01-01T10:00:00.100Z', tab: 'files' }),
			`/page/${KEY}/2026-01-01T10:00:00.100Z?tab=files`
		);
		assert.equal(pageHref(KEY, { on: '2023-06-01' }), `/page/${KEY}?on=2023-06-01`);
		assert.equal(pageHref(KEY, { on: '2023-06-01', tab: 'linked' }), `/page/${KEY}?on=2023-06-01&tab=linked`);
		assert.equal(pageHref(KEY, { time: '2026-11-03T15:07:37Z', tab: 'source' }), `/page/${KEY}/2026-11-03T15:07:37Z`);
	});

	test('writes the search that a page was opened from, also an empty one', () => {
		assert.equal(
			pageHref('a:no', { time: '2024-02-02T09:00:00.000Z', search: 'q=arbeidsevne&page=2' }),
			'/page/a:no/2024-02-02T09:00:00.000Z?search=q%3Darbeidsevne%26page%3D2'
		);
		assert.equal(pageHref('a:no', { search: '' }), '/page/a:no?search=');
		assert.equal(
			pageHref('a:no', { on: '2023-06-01', tab: 'files', search: 'q=aap+%22rett+til%22' }),
			'/page/a:no?on=2023-06-01&tab=files&search=q%3Daap%2B%2522rett%2Btil%2522'
		);
		assert.equal(new URLSearchParams('search=q%3Daap%2B%2522rett%2Btil%2522').get('search'), 'q=aap+%22rett+til%22');
	});

	test('writes a URL without its scheme', () => {
		assert.equal(withoutScheme('https://www.nav.no/aap'), 'www.nav.no/aap');
		assert.equal(withoutScheme('http://www.nav.no/aap'), 'www.nav.no/aap');
		assert.equal(withoutScheme('www.nav.no/https://x'), 'www.nav.no/https://x');
	});

	test('returns the content id in a key, and none for a key that is made from a path', () => {
		assert.equal(contentIdOf(KEY), 'baf59cae-6de9-48fb-b8fb-4d873a275112');
		assert.equal(contentIdOf('path:/sok?ord=aap'), undefined);
		assert.equal(contentIdOf('path:/a:b'), undefined);
		assert.equal(contentIdOf('uten-kolon'), undefined);
		assert.equal(contentIdOf(':no'), undefined);
	});

	test('writes the slashes of a key that is made from a path as %2F', () => {
		assert.equal(segmentOf('path:/aap'), 'path:%2Faap');
		assert.equal(pageHref('path:/sok?ord=aap'), '/page/path:%2Fsok%3Ford%3Daap');
		assert.equal(documentHref('path:/aap', 2), '/document/path:%2Faap/2');
	});

	test('reads the tab from a URL', () => {
		assert.equal(tabOf('files'), 'files');
		assert.equal(tabOf('linked'), 'linked');
		assert.equal(tabOf('source'), 'source');
		assert.equal(tabOf('noe annet'), 'source');
		assert.equal(tabOf(null), 'source');
	});

	test('writes the URL of the PDF of a version, with the slashes of a key that is made from a path as %2F', () => {
		assert.equal(exportHref(KEY, 39), `/export/${KEY}/39`);
		assert.equal(exportHref('path:/sok?ord=aap', 2), '/export/path:%2Fsok%3Ford%3Daap/2');
	});

	test('opens the dialog of the export by adding export=pdf, and keeps the other parameters', () => {
		assert.equal(
			withExport(new URL(`http://v.test/page/${KEY}/2026-11-03T15:07:37Z?tab=files`)),
			`/page/${KEY}/2026-11-03T15:07:37Z?tab=files&export=pdf`
		);
		assert.equal(
			withExport(new URL('http://v.test/page/k:no?on=2023-06-01&search=q%3Daap&tab=linked')),
			'/page/k:no?on=2023-06-01&search=q%3Daap&tab=linked&export=pdf'
		);
		assert.equal(withExport(new URL('http://v.test/page/k:no?export=zip')), '/page/k:no?export=pdf');
		assert.equal(withExport(new URL('http://v.test/page/path:%2Faap')), '/page/path:%2Faap?export=pdf');
	});

	test('closes the dialog of the export by removing export, and keeps the other parameters', () => {
		assert.equal(
			withoutExport(new URL(`http://v.test/page/${KEY}/2026-11-03T15:07:37Z?tab=files&export=pdf`)),
			`/page/${KEY}/2026-11-03T15:07:37Z?tab=files`
		);
		assert.equal(
			withoutExport(new URL('http://v.test/page/k:no?export=pdf&on=2023-06-01&search=q%3Daap')),
			'/page/k:no?on=2023-06-01&search=q%3Daap'
		);
		assert.equal(withoutExport(new URL('http://v.test/page/k:no?export=pdf')), '/page/k:no');
	});

	test('writes the URL of the bytes of a file, with the id as one segment and the name encoded', () => {
		assert.equal(
			fileHref(
				'dd43500e-b26c-4b88-bdaf-1038b63c7ef4:17abb5180c9ca9ecc0b5b2dbb5908b8ed115ae7d',
				'201908-arbs050-mottakere-av-dagpenger-tiltakspenger-ventelonn.en-maaned.pdf'
			),
			'/file/dd43500e-b26c-4b88-bdaf-1038b63c7ef4:17abb5180c9ca9ecc0b5b2dbb5908b8ed115ae7d/201908-arbs050-mottakere-av-dagpenger-tiltakspenger-ventelonn.en-maaned.pdf'
		);
		assert.equal(
			fileHref('https://www.nav.no/x/tall.pdf', 'Søknad 2019.pdf', { download: true }),
			'/file/https:%2F%2Fwww.nav.no%2Fx%2Ftall.pdf/S%C3%B8knad%202019.pdf?download'
		);
		assert.equal(fileHref('a:b', 'x?y#z.pdf', { download: false }), '/file/a:b/x%3Fy%23z.pdf');
	});

	test('opens a file by setting file, and keeps the time, the tab, the date and the search', () => {
		assert.equal(
			withFile(new URL(`http://v.test/page/${KEY}/2019-12-01T19:46:03Z?tab=files`), 'dd43500e:17ab'),
			`/page/${KEY}/2019-12-01T19:46:03Z?tab=files&file=dd43500e%3A17ab`
		);
		assert.equal(
			withFile(new URL('http://v.test/page/k:no?on=2023-06-01&tab=files&file=gammel&search=q%3Daap'), 'ny'),
			'/page/k:no?on=2023-06-01&tab=files&file=ny&search=q%3Daap'
		);
		assert.equal(
			withFile(new URL('http://v.test/page/k:no?tab=files'), 'https://www.nav.no/x/tall.pdf'),
			'/page/k:no?tab=files&file=https%3A%2F%2Fwww.nav.no%2Fx%2Ftall.pdf'
		);
	});

	test('closes a file by removing file, and keeps the other parameters', () => {
		assert.equal(
			withoutFile(new URL('http://v.test/page/k:no/2019-12-01T19:46:03Z?tab=files&file=a%3Ab&search=q%3Daap')),
			'/page/k:no/2019-12-01T19:46:03Z?tab=files&search=q%3Daap'
		);
		assert.equal(withoutFile(new URL('http://v.test/page/k:no?file=a%3Ab')), '/page/k:no');
	});

	test('reads the id of the opened file from a URL, and none from an empty or a missing file', () => {
		assert.equal(openedFileOf(new URL('http://v.test/page/k:no?tab=files&file=a%3Ab')), 'a:b');
		assert.equal(
			openedFileOf(new URL(`http://v.test${withFile(new URL('http://v.test/p'), 'https://www.nav.no/x/tall.pdf')}`)),
			'https://www.nav.no/x/tall.pdf'
		);
		assert.equal(openedFileOf(new URL('http://v.test/page/k:no?file=')), undefined);
		assert.equal(openedFileOf(new URL('http://v.test/page/k:no?tab=files')), undefined);
	});

	test('tells that the dialog of the export is open only with export=pdf', () => {
		assert.equal(isExportOpen(new URL('http://v.test/page/k:no?tab=files&export=pdf')), true);
		assert.equal(isExportOpen(new URL('http://v.test/page/k:no?export=zip')), false);
		assert.equal(isExportOpen(new URL('http://v.test/page/k:no')), false);
	});
});
