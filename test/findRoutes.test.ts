// node:test's test() returns a promise the runner tracks itself
/* oxlint-disable typescript/no-floating-promises */
// Tests of the load functions of screens 1, 2 and 3: the start page, `/search` and `/open`. Each test calls a load
// function with an event of its own, and a reader that the test writes: it records each call, and returns what the
// test gave it. What the reader finds is tested in `test/opensearch/`, and the screens in `test/app/`.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { isRedirect } from '@sveltejs/kit';
import type { Archive, Coverage, UrlAnswer, FilterValues, SearchResult } from '@navikt/navno-archive-client';
import { load as loadOpen } from '../src/routes/open/+page.server.ts';
import { load as loadStart } from '../src/routes/+page.server.ts';
import { load as loadSearch } from '../src/routes/search/+page.server.ts';

const AAP = 'baf59cae-6de9-48fb-b8fb-4d873a275112:no';

const COVERAGE: Coverage = { from: '2019-12-01T19:46:03.057Z', checkedSince: '2026-12-05T01:11:00.000Z' };

const VALUES: FilterValues = { types: ['no.nav.navno:content-page-with-sidemenus'], languages: ['no', 'nn'] };

// A result of `search()` with no hits in it: the load function passes on what it gets, whatever the hits are
const resultOf = (page: number, lastPage: number): SearchResult => ({ matchingPages: 21, hits: [], page, lastPage });

// The search that `searchOf()` reads from a query string with no parameters
const EMPTY = { text: '', sort: 'best', page: 1, statuses: [], types: [], languages: [] };

// Makes a reader that records each call of the four functions that screens 1 to 3 read, and answers each with what
// the test gives it. It has the origin of the URLs in the archive that the test gives it, or that of nav.no. Any other
// function of the reader is not there, and a call of it throws.
const recordingReader = ({
	result = resultOf(1, 3),
	answer = { answer: 'never' },
	siteOrigin = 'https://www.nav.no',
}: { result?: SearchResult; answer?: UrlAnswer; siteOrigin?: string } = {}) => {
	const calls: [string, ...unknown[]][] = [];
	const reader: Pick<Archive, 'search' | 'filterValues' | 'openByUrl' | 'coverage' | 'siteOrigin'> = {
		siteOrigin,
		search: async (query) => {
			calls.push(['search', query]);
			return result;
		},
		filterValues: async () => {
			calls.push(['filterValues']);
			return VALUES;
		},
		openByUrl: async (question) => {
			calls.push(['openByUrl', question]);
			return answer;
		},
		coverage: async () => {
			calls.push(['coverage']);
			return COVERAGE;
		},
	};
	return { reader, calls };
};

// Makes the parts of the event of a request that the three load functions read
const event = (path: string, reader: ReturnType<typeof recordingReader>['reader']) =>
	({ url: new URL(path, 'http://viewer.test'), params: {}, locals: { archive: reader } }) as never;

type SearchData = {
	query: unknown;
	notDates: { from?: string; to?: string };
	values: FilterValues;
	result?: SearchResult;
	first?: number;
	reachable?: number;
};

type OpenData = { typed: { url: string; on: string }; notADate?: true; answer?: UrlAnswer; coverage?: Coverage };

// Runs the load function of `/search` for a path, with a reader that answers `search()` with a result
const search = async (path: string, result?: SearchResult) => {
	const { reader, calls } = recordingReader(result === undefined ? {} : { result });
	const data = (await loadSearch(event(path, reader))) as SearchData;
	return { data, calls };
};

// Runs the load function of `/open` for a path, with a reader that answers `openByUrl()` with an answer
const open = async (path: string, answer?: UrlAnswer) => {
	const { reader, calls } = recordingReader(answer === undefined ? {} : { answer });
	const data = (await loadOpen(event(path, reader))) as OpenData;
	return { data, calls };
};

// Asserts that a load function answers with 307 to a URL, and returns the calls that it made of the reader before
const redirectOf = async (
	load: typeof loadSearch | typeof loadOpen,
	path: string,
	options: Parameters<typeof recordingReader>[0] = {}
) => {
	const { reader, calls } = recordingReader(options);
	let location: string | undefined;
	await assert.rejects(
		async () => load(event(path, reader)),
		(thrown) => {
			assert.ok(isRedirect(thrown), `expected a redirect for ${path}`);
			assert.equal(thrown.status, 307);
			location = thrown.location;
			return true;
		}
	);
	return { location, calls };
};

describe('the load function of the start page', () => {
	test('returns what the archive covers, with one call', async () => {
		const { reader, calls } = recordingReader();

		assert.deepEqual(await loadStart(event('/', reader)), { coverage: COVERAGE });
		assert.deepEqual(calls, [['coverage']]);
	});
});

describe('the load function of /search', () => {
	test('searches for the text of the URL, and returns the result of the search as it is', async () => {
		const result = resultOf(1, 3);
		const { data, calls } = await search('/search?q=arbeidsevne', result);

		const query = { ...EMPTY, text: 'arbeidsevne' };
		assert.deepEqual(calls, [['filterValues'], ['search', query]]);
		assert.equal(data.result, result);
		assert.deepEqual(data, { query, notDates: {}, values: VALUES, result, first: 1, reachable: 30 });
	});

	test('lists every page of the archive for /search without parameters', async () => {
		const { calls } = await search('/search');

		assert.deepEqual(calls, [['filterValues'], ['search', EMPTY]]);
	});

	test('gives the search each filter and each sorting of the URL', async () => {
		const cases: [string, object][] = [
			['sort=newest', { sort: 'newest' }],
			['sort=oldest', { sort: 'oldest' }],
			['from=2026-11-10&to=2026-11-20', { from: '2026-11-10', to: '2026-11-20' }],
			['from=2026-11-10', { from: '2026-11-10' }],
			['status=gone', { statuses: ['gone'] }],
			['status=page&status=redirect', { statuses: ['page', 'redirect'] }],
			['type=a&type=b', { types: ['a', 'b'] }],
			['lang=en&lang=nn', { languages: ['en', 'nn'] }],
			['prefix=www.nav.no%2Fno%2F', { urlPrefix: 'www.nav.no/no/' }],
		];
		const searched = await Promise.all(cases.map(([parameters]) => search(`/search?q=aap&${parameters}`)));

		for (const [index, [parameters, expected]] of cases.entries()) {
			assert.deepEqual(searched[index]?.calls[1], ['search', { ...EMPTY, text: 'aap', ...expected }], parameters);
		}
	});

	test('asks for the page of hits in the URL, and returns the number of its first hit', async () => {
		const { data, calls } = await search('/search?q=aap&page=3', resultOf(3, 3));

		assert.deepEqual(calls[1], ['search', { ...EMPTY, text: 'aap', page: 3 }]);
		assert.equal(data.first, 21);
		assert.equal(data.reachable, 30);
	});

	test('counts as reachable the hits of the pages that can be asked for, which OpenSearch limits to 10 000', async () => {
		const { data } = await search('/search?q=aap&page=1000', { ...resultOf(1000, 1000), matchingPages: 16_000 });

		assert.equal(data.first, 9991);
		assert.equal(data.reachable, 10_000);
	});

	test('answers a search that a form sends, with its empty fields and its defaults, with 307 to its one URL', async () => {
		const formSent =
			'/search?q=+arbeidsevne+&sort=best&from=&to=&status=page&status=gone&status=redirect&prefix=www.nav.no%2F';

		assert.deepEqual(await redirectOf(loadSearch, formSent), { location: '/search?q=arbeidsevne', calls: [] });
	});

	test('answers a URL with its parameters in another order, or with a parameter that a search does not have, with 307', async () => {
		assert.deepEqual(await redirectOf(loadSearch, '/search?lang=nn&q=aap'), {
			location: '/search?q=aap&lang=nn',
			calls: [],
		});
		assert.deepEqual(await redirectOf(loadSearch, '/search?q=aap&utm_source=x'), {
			location: '/search?q=aap',
			calls: [],
		});
	});

	test('answers a date written as dd.mm.yyyy with 307 to the same date as yyyy-mm-dd', async () => {
		assert.deepEqual(await redirectOf(loadSearch, '/search?q=arbeidsevne&from=10.11.2026&to=20.11.2026'), {
			location: '/search?q=arbeidsevne&from=2026-11-10&to=2026-11-20',
			calls: [],
		});
	});

	test('answers a page of hits after the last one with 307 to the last one, after both calls', async () => {
		assert.deepEqual(await redirectOf(loadSearch, '/search?q=arbeidsevne&page=9', { result: resultOf(9, 3) }), {
			location: '/search?q=arbeidsevne&page=3',
			calls: [['filterValues'], ['search', { ...EMPTY, text: 'arbeidsevne', page: 9 }]],
		});
		// The first page has no `page` in its URL
		assert.deepEqual(
			(await redirectOf(loadSearch, '/search?q=finnesikkeord&page=2', { result: resultOf(2, 1) })).location,
			'/search?q=finnesikkeord'
		);
	});

	test('answers a search text that is a URL on nav.no with 307 to /open, without a call', async () => {
		assert.deepEqual(await redirectOf(loadSearch, '/search?q=www.nav.no%2Faap'), {
			location: '/open?url=www.nav.no%2Faap',
			calls: [],
		});
		// Also from a URL that would be shortened, and with the spaces around the text left out
		assert.deepEqual(await redirectOf(loadSearch, '/search?q=+%2Faap+&sort=best&from=31.02.2026'), {
			location: '/open?url=%2Faap',
			calls: [],
		});
	});

	// Found in the viewer in dev on 2026-12-09: every URL in the archive there starts with https://www.ekstern.dev.nav.no
	test('answers a search text that is a URL on the origin of the archive with 307 to /open, without a call', async () => {
		const dev = { siteOrigin: 'https://www.ekstern.dev.nav.no' };

		assert.deepEqual(await redirectOf(loadSearch, '/search?q=https%3A%2F%2Fwww.ekstern.dev.nav.no%2Faap', dev), {
			location: '/open?url=https%3A%2F%2Fwww.ekstern.dev.nav.no%2Faap',
			calls: [],
		});
		assert.deepEqual(await redirectOf(loadSearch, '/search?q=www.nav.no%2Faap', dev), {
			location: '/open?url=www.nav.no%2Faap',
			calls: [],
		});
		// The archive in prod has no page on that origin, so the text is searched for as words
		const { calls } = await search('/search?q=https%3A%2F%2Fwww.ekstern.dev.nav.no%2Faap');
		assert.deepEqual(calls[1], ['search', { ...EMPTY, text: 'https://www.ekstern.dev.nav.no/aap' }]);
	});

	test('leaves the whole site on the origin of the archive out of the URL of a search, as no filter', async () => {
		const dev = { siteOrigin: 'https://www.ekstern.dev.nav.no' };

		assert.deepEqual(await redirectOf(loadSearch, '/search?q=aap&prefix=www.ekstern.dev.nav.no', dev), {
			location: '/search?q=aap',
			calls: [],
		});
		assert.deepEqual(
			await redirectOf(loadSearch, '/search?q=aap&prefix=https%3A%2F%2Fwww.ekstern.dev.nav.no%2F', dev),
			{
				location: '/search?q=aap',
				calls: [],
			}
		);
		// A start of the URL on nav.no, or on the origin, is a filter, and stays in the URL
		const { reader, calls } = recordingReader(dev);
		await loadSearch(event('/search?q=aap&prefix=www.ekstern.dev.nav.no%2Fno%2F', reader));
		assert.deepEqual(calls[1], ['search', { ...EMPTY, text: 'aap', urlPrefix: 'www.ekstern.dev.nav.no/no/' }]);
	});

	test('runs no search with a date that is not a date, and returns what was typed, without a redirect', async () => {
		const { data, calls } = await search('/search?q=arbeidsevne&from=31.02.2026');

		assert.deepEqual(calls, [['filterValues']]);
		assert.deepEqual(data, {
			query: { ...EMPTY, text: 'arbeidsevne' },
			notDates: { from: '31.02.2026' },
			values: VALUES,
		});
	});

	test('keeps a URL with a date that is not a date as it is, also when it would be shortened', async () => {
		const { data, calls } = await search('/search?q=+arbeidsevne+&sort=best&from=10.11.2026&to=i+dag');

		assert.deepEqual(calls, [['filterValues']]);
		assert.deepEqual(data.notDates, { to: 'i dag' });
		assert.deepEqual(data.query, { ...EMPTY, text: 'arbeidsevne', from: '2026-11-10' });
	});

	test('runs no search for a period that ends before it starts, and returns the search', async () => {
		const { data, calls } = await search('/search?q=arbeidsevne&from=2026-11-20&to=2026-11-10');

		assert.deepEqual(calls, [['filterValues']]);
		assert.deepEqual(data, {
			query: { ...EMPTY, text: 'arbeidsevne', from: '2026-11-20', to: '2026-11-10' },
			notDates: {},
			values: VALUES,
		});
	});

	test('shortens the URL of a period that ends before it starts, and keeps both dates in it, without a call', async () => {
		assert.deepEqual(await redirectOf(loadSearch, '/search?q=arbeidsevne&sort=best&from=20.11.2026&to=10.11.2026'), {
			location: '/search?q=arbeidsevne&from=2026-11-20&to=2026-11-10',
			calls: [],
		});
	});

	test('searches a period of one day, and a period that starts in the future', async () => {
		const oneDay = await search('/search?q=aap&from=2026-11-20&to=2026-11-20');
		const future = await search('/search?q=aap&from=2099-01-01');

		assert.deepEqual(oneDay.calls.map(([name]) => name).sort(), ['filterValues', 'search']);
		assert.deepEqual(future.calls.map(([name]) => name).sort(), ['filterValues', 'search']);
	});
});

describe('the load function of /open', () => {
	test('answers /open without a URL with 307 to the start page, without a call', async () => {
		assert.deepEqual(await redirectOf(loadOpen, '/open'), { location: '/', calls: [] });
		assert.deepEqual(await redirectOf(loadOpen, '/open?url=+&on=27.11.2026'), { location: '/', calls: [] });
	});

	test('answers with 307 to the page on the date, and asks with the date as yyyy-mm-dd', async () => {
		const answer: UrlAnswer = { answer: 'page', key: AAP, on: '2026-11-27' };

		assert.deepEqual(await redirectOf(loadOpen, '/open?url=www.nav.no%2Faap&on=27.11.2026', { answer }), {
			location: `/page/${AAP}?on=2026-11-27`,
			calls: [['openByUrl', { url: 'www.nav.no/aap', on: '2026-11-27' }]],
		});
	});

	test('asks without a date when the field of the date is empty, and answers with 307 to the page as it is now', async () => {
		const answer: UrlAnswer = { answer: 'page', key: AAP };

		assert.deepEqual(await redirectOf(loadOpen, '/open?url=www.nav.no%2Faap&on=', { answer }), {
			location: `/page/${AAP}`,
			calls: [['openByUrl', { url: 'www.nav.no/aap' }]],
		});
		assert.deepEqual((await redirectOf(loadOpen, '/open?url=www.nav.no%2Faap', { answer })).calls, [
			['openByUrl', { url: 'www.nav.no/aap' }],
		]);
	});

	test('asks with the URL and the date without the spaces around them', async () => {
		const answer: UrlAnswer = { answer: 'page', key: AAP, on: '2020-03-01' };

		assert.deepEqual((await redirectOf(loadOpen, '/open?url=+www.nav.no%2Faap+&on=+1.3.2020+', { answer })).calls, [
			['openByUrl', { url: 'www.nav.no/aap', on: '2020-03-01' }],
		]);
	});

	test('reads a field of the date with only spaces in it as empty', async () => {
		const { data, calls } = await open('/open?url=www.nav.no%2Ffinnes-ikke&on=++');

		assert.deepEqual(calls[0], ['openByUrl', { url: 'www.nav.no/finnes-ikke' }]);
		assert.deepEqual(data.typed, { url: 'www.nav.no/finnes-ikke', on: '' });
	});

	test('returns what was typed for a date that is not a date, without a call', async () => {
		const { data, calls } = await open('/open?url=www.nav.no%2Faap&on=31.02.2026');

		assert.deepEqual(calls, []);
		assert.deepEqual(data, { typed: { url: 'www.nav.no/aap', on: '31.02.2026' }, notADate: true });
	});

	test('returns the answer never with what the archive covers', async () => {
		const { data, calls } = await open('/open?url=www.nav.no%2Ffinnes-ikke');

		assert.deepEqual(calls, [['openByUrl', { url: 'www.nav.no/finnes-ikke' }], ['coverage']]);
		assert.deepEqual(data, {
			typed: { url: 'www.nav.no/finnes-ikke', on: '' },
			answer: { answer: 'never' },
			coverage: COVERAGE,
		});
	});

	test('returns the answers before-first and other-url as they are, without what the archive covers', async () => {
		const answers: UrlAnswer[] = [
			{
				answer: 'before-first',
				key: AAP,
				on: '2020-03-01',
				first: { number: 1, capturedAt: '2021-05-10T11:03:55.468Z' },
				title: 'Arbeidsavklaringspenger (AAP) - nav.no',
			},
			{
				answer: 'other-url',
				key: 'c:no',
				on: '2026-11-27',
				urlOnDate: 'https://www.nav.no/ny',
				urlNow: 'https://www.nav.no/ny',
				until: '2024-02-04T09:00:00.000Z',
			},
		];
		const opened = await Promise.all(
			answers.map((answer) => open('/open?url=www.nav.no%2Fgammel&on=27.11.2026', answer))
		);

		for (const [index, answer] of answers.entries()) {
			assert.deepEqual(opened[index]?.calls, [['openByUrl', { url: 'www.nav.no/gammel', on: '2026-11-27' }]]);
			assert.deepEqual(opened[index]?.data, { typed: { url: 'www.nav.no/gammel', on: '27.11.2026' }, answer });
		}
	});
});
