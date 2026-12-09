import { error, redirect } from '@sveltejs/kit';
import { notADate } from '#lib/findWording.ts';
import { startOfNextDay, shownEntry } from '@navikt/navno-archive-client';
import { dateInNorway, dateOf } from '#lib/format.ts';
import { detailsOf, noEntryMessage, redirectsToItself, shownDate } from '#lib/history.ts';
import { pageHref, tabOf, type Tab } from '#lib/links.ts';
import { linkedFilesOf } from '#lib/server/document.ts';
import { NO_SNAPSHOT } from '#lib/wording.ts';
import type { PageServerLoad } from './$types';

// The most pages that the Linked from tab lists. The tab has the number of all of them.
const MOST_LINKED_PAGES = 100;

// Reads the date in `on` as `dateOf()` reads a date that is typed, and returns it as yyyy-mm-dd. Throws a redirect
// to the URL with the date as yyyy-mm-dd when it is written another way, or without `on` when it is empty, and a 404
// when it is not a date.
//
// `?on=27.11.2026` → a redirect to `?on=2026-11-27`. `?on=2026-11-27` → `'2026-11-27'`. `?on=31.02.2026` → a 404 with
// "“31.02.2026” is not a date. Write a date as dd.mm.yyyy, such as 27.11.2026."
const onDateOf = (url: URL, key: string, keep: { tab: Tab; search?: string }): string | undefined => {
	const asked = url.searchParams.get('on');
	if (asked === null) return undefined;
	const typed = asked.trim();
	const date = dateOf(typed);
	if (typed !== '' && date === undefined) {
		const { heading, body } = notADate(typed);
		error(404, `${heading} ${body}`);
	}
	// The form with the date sends what was typed, so a date has one URL, with the tab and the search kept
	if (date !== asked) redirect(307, pageHref(key, { ...(date === undefined ? {} : { on: date }), ...keep }));
	return date;
};

// Loads the entry that the URL asks for: the one from the time in the path, the one from the date in `on`, or the
// newest. SvelteKit runs it again when the time, `on`, `tab` or `search` changes, because those are what it reads of
// the URL.
export const load: PageServerLoad = async ({ params, url, locals, parent }) => {
	const tab = tabOf(url.searchParams.get('tab'));
	// The search that the page was opened from, which a redirect to another URL of the same page keeps
	const search = url.searchParams.get('search') ?? undefined;
	const keep = { tab, ...(search === undefined ? {} : { search }) };
	// A time in the path wins over a date
	const on = params.time === undefined ? onDateOf(url, params.key, keep) : undefined;
	const { page, entries } = await parent();

	const entry = shownEntry(entries, { time: params.time, on });
	if (!entry) error(404, noEntryMessage({ time: params.time, on }));
	// An entry has one URL: any other time that finds it, such as one with decimals or one between two entries, is
	// sent to it. 307 and not 308, because the same time can find another entry if the archive is made again.
	if (params.time !== undefined && params.time !== entry.time) {
		redirect(307, pageHref(params.key, { time: entry.time, ...keep }));
	}

	const today = dateInNorway(Date.now());
	const date = shownDate(entry, { on, checkedAt: page.checkedAt, today });
	// `shownDate()` returns a date that `startOfNextDay()` reads: the date of the URL was read by `shownEntry()`
	const before = startOfNextDay(date)!;

	if (entry.status === 'gone') return { number: entry.number, on, today };

	if (entry.status === 'redirect') {
		// A redirect to the URL of the page itself has no other page to open, so none is looked for. The ingester stores
		// a redirect without a `location` header so.
		if (redirectsToItself(entry)) return { number: entry.number, on, today };
		const found = await locals.archive.pageWithUrl(entry.location ?? entry.url, before);
		return {
			number: entry.number,
			on,
			today,
			...(found === undefined || found === params.key ? {} : { target: found }),
		};
	}

	const [snapshot, linking] = await Promise.all([
		locals.archive.snapshot(params.key, entry.number),
		locals.archive.linkedFrom(entry.url, { before, except: params.key }),
	]);
	// The list of the history found the entry, so the archive has its snapshot, unless it was deleted in between
	if (!snapshot) error(404, NO_SNAPSHOT);

	const shown = linking.slice(0, MOST_LINKED_PAGES);
	const titles = tab === 'linked' ? await locals.archive.snapshotTitles(shown) : [];
	const pages = shown.flatMap(({ key, number, since, unbroken }) => {
		const found = titles.find((title) => title.key === key && title.number === number);
		if (!found) return [];
		return [{ key, url: found.url, ...(found.title === undefined ? {} : { title: found.title }), since, unbroken }];
	});

	return {
		number: entry.number,
		on,
		today,
		details: detailsOf(snapshot),
		// Whether a file can be opened is read from `locals`, and not from the URL: the file that is opened, `file`, is
		// read only by the components, so opening a file runs no load function
		...(tab === 'files'
			? { files: await linkedFilesOf(locals.archive, snapshot), canOpenFiles: locals.files !== undefined }
			: {}),
		linked: { count: linking.length, ...(tab === 'linked' ? { pages } : {}) },
	};
};
