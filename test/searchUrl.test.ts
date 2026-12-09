// node:test's test() returns a promise the runner tracks itself
/* oxlint-disable typescript/no-floating-promises */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { endsBeforeStart, openHref, pastedUrlOf, queryStringOf, searchHref, searchOf } from '#lib/searchUrl.ts';

const read = (queryString: string) => searchOf(new URLSearchParams(queryString));

const EMPTY = { text: '', sort: 'best', page: 1, statuses: [], types: [], languages: [] };

// The origin of the URLs in the test archive in dev
const DEV = 'https://www.ekstern.dev.nav.no';

// The start of the URL that `searchOf()` reads from a query string with that origin
const devPrefixOf = (queryString: string) => searchOf(new URLSearchParams(queryString), DEV).query.urlPrefix;

describe('searchOf', () => {
	test('reads every parameter of a search', () => {
		assert.deepEqual(
			read(
				'q=%22rett+til%22+aap&sort=newest&from=1.1.2025&to=2025-06-30&status=gone&status=page&type=b&type=a&type=a&lang=nn&prefix=+www.nav.no%2Fno%2F&page=3'
			),
			{
				query: {
					text: '"rett til" aap',
					sort: 'newest',
					page: 3,
					statuses: ['page', 'gone'],
					types: ['a', 'b'],
					languages: ['nn'],
					from: '2025-01-01',
					to: '2025-06-30',
					urlPrefix: 'www.nav.no/no/',
				},
				notDates: {},
			}
		);
	});

	test('reads a URL without parameters as the search without words, with every default', () => {
		assert.deepEqual(read(''), { query: EMPTY, notDates: {} });
	});

	test('reads the text without the spaces around it', () => {
		assert.equal(read('q=+arbeidsevne+').query.text, 'arbeidsevne');
		assert.equal(read('q=+++').query.text, '');
	});

	test('reads each sorting, and anything else as the best match', () => {
		assert.equal(read('sort=best').query.sort, 'best');
		assert.equal(read('sort=newest').query.sort, 'newest');
		assert.equal(read('sort=oldest').query.sort, 'oldest');
		assert.equal(read('sort=eldst').query.sort, 'best');
		assert.equal(read('sort=').query.sort, 'best');
	});

	test('reads a date in either form, and keeps what is not a date out of the search', () => {
		assert.deepEqual(read('q=aap&from=31.02.2025&to=i+dag&sort=eldst&page=0&status=borte'), {
			query: { ...EMPTY, text: 'aap' },
			notDates: { from: '31.02.2025', to: 'i dag' },
		});
		assert.deepEqual(read('from=10.11.2026&to=2026-11-20'), {
			query: { ...EMPTY, from: '2026-11-10', to: '2026-11-20' },
			notDates: {},
		});
		assert.deepEqual(read('from=+31.02.2026+'), { query: EMPTY, notDates: { from: '31.02.2026' } });
	});

	test('reads an empty field for a date as no date', () => {
		assert.deepEqual(read('from=&to=+'), { query: EMPTY, notDates: {} });
	});

	test('reads the statuses in their order, and all three as none', () => {
		assert.deepEqual(read('status=redirect&status=page').query.statuses, ['page', 'redirect']);
		assert.deepEqual(read('status=gone').query.statuses, ['gone']);
		assert.deepEqual(read('status=page&status=gone&status=redirect').query.statuses, []);
		assert.deepEqual(read('status=borte').query.statuses, []);
	});

	test('reads each type and each language once, sorted, without the empty ones', () => {
		assert.deepEqual(read('type=b&type=a&type=b&type=').query.types, ['a', 'b']);
		assert.deepEqual(read('lang=nn&lang=en&lang=nn').query.languages, ['en', 'nn']);
	});

	test('reads the start of the URL only when it is a filter', () => {
		assert.equal(read('prefix=+www.nav.no%2Fno%2F+').query.urlPrefix, 'www.nav.no/no/');
		assert.equal(read('prefix=www.nav.no%2F').query.urlPrefix, undefined);
		assert.equal(read('prefix=').query.urlPrefix, undefined);
		assert.equal(read('prefix=example.com').query.urlPrefix, 'example.com');
	});

	// Found in the viewer in dev on 2026-12-09: every URL in the archive there starts with https://www.ekstern.dev.nav.no
	test('reads the start of the URL as a filter by the origin of the archive that it is given', () => {
		assert.equal(devPrefixOf('prefix=www.ekstern.dev.nav.no'), undefined);
		assert.equal(devPrefixOf('prefix=https%3A%2F%2Fwww.ekstern.dev.nav.no%2F'), undefined);
		assert.equal(devPrefixOf('prefix=www.nav.no%2F'), undefined);
		assert.equal(devPrefixOf('prefix=www.ekstern.dev.nav.no%2Fno%2F'), 'www.ekstern.dev.nav.no/no/');
		assert.equal(devPrefixOf('prefix=www.nav.no%2Fno%2F'), 'www.nav.no/no/');
		// Without the origin, the host of the archive in dev is another host, and a filter that finds nothing
		assert.equal(read('prefix=www.ekstern.dev.nav.no').query.urlPrefix, 'www.ekstern.dev.nav.no');
	});

	test('reads the page of hits as a whole number from 1, and anything else as 1', () => {
		assert.equal(read('page=2').query.page, 2);
		assert.equal(read('page=0').query.page, 1);
		assert.equal(read('page=-2').query.page, 1);
		assert.equal(read('page=2.5').query.page, 1);
		assert.equal(read('page=2x').query.page, 1);
		assert.equal(read('page=1e1').query.page, 1);
		assert.equal(read('page=+2').query.page, 1);
		assert.equal(read('page=0x10').query.page, 1);
		assert.equal(read('page=99999999999999999999').query.page, 1);
		assert.equal(read('page=').query.page, 1);
	});

	test('reads the first value of a parameter that is there twice', () => {
		assert.equal(read('q=aap&q=dagpenger').query.text, 'aap');
		assert.equal(read('sort=oldest&sort=newest').query.sort, 'oldest');
		assert.equal(read('page=2&page=3').query.page, 2);
	});

	test('leaves out a parameter that the search does not have', () => {
		assert.deepEqual(read('q=aap&ord=dagpenger&search=x'), { query: { ...EMPTY, text: 'aap' }, notDates: {} });
	});
});

describe('queryStringOf and searchHref', () => {
	test('writes every parameter of a search, in the order of the table', () => {
		const { query } = read(
			'q=%22rett+til%22+aap&sort=newest&from=1.1.2025&to=2025-06-30&status=gone&status=page&type=b&type=a&type=a&lang=nn&prefix=+www.nav.no%2Fno%2F&page=3'
		);
		assert.equal(
			searchHref(query),
			'/search?q=%22rett+til%22+aap&sort=newest&from=2025-01-01&to=2025-06-30&status=page&status=gone&type=a&type=b&lang=nn&prefix=www.nav.no%2Fno%2F&page=3'
		);
	});

	test('leaves out every value that is the default, and writes /search alone for the search without words', () => {
		const everyDefault = {
			text: ' ',
			sort: 'best' as const,
			page: 1,
			statuses: ['page' as const, 'gone' as const, 'redirect' as const],
			types: [],
			languages: [],
			urlPrefix: 'www.nav.no/',
		};
		assert.equal(queryStringOf(everyDefault), '');
		assert.equal(searchHref(everyDefault), '/search');
		assert.equal(searchHref({ text: '' }), '/search');
	});

	test('writes the text without the spaces around it', () => {
		assert.equal(queryStringOf({ text: ' arbeidsevne ' }), 'q=arbeidsevne');
	});

	test('writes the sorting when it is not the best match', () => {
		assert.equal(queryStringOf({ text: '', sort: 'oldest' }), 'sort=oldest');
		assert.equal(queryStringOf({ text: '', sort: 'best' }), '');
	});

	test('writes a date as yyyy-mm-dd', () => {
		assert.equal(queryStringOf({ text: '', from: '2026-11-10', to: '20.11.2026' }), 'from=2026-11-10&to=2026-11-20');
		assert.equal(queryStringOf({ text: '', from: '10.11.2026', to: '2026-11-20' }), 'from=2026-11-10&to=2026-11-20');
	});

	test('writes one or two statuses, in their order, each once', () => {
		assert.equal(queryStringOf({ text: '', statuses: ['redirect', 'page', 'page'] }), 'status=page&status=redirect');
		assert.equal(queryStringOf({ text: '', statuses: [] }), '');
	});

	test('writes each type and each language once, sorted', () => {
		assert.equal(
			queryStringOf({ text: '', types: ['b', 'a', 'b'], languages: ['nn', 'en'] }),
			'type=a&type=b&lang=en&lang=nn'
		);
	});

	test('writes the start of the URL without the spaces around it, when it is a filter', () => {
		assert.equal(queryStringOf({ text: '', urlPrefix: ' www.nav.no/no/ ' }), 'prefix=www.nav.no%2Fno%2F');
		assert.equal(queryStringOf({ text: '', urlPrefix: 'nav.no' }), '');
	});

	test('writes the page of hits when it is after the first', () => {
		assert.equal(searchHref({ text: 'arbeidsevne', page: 2 }), '/search?q=arbeidsevne&page=2');
		assert.equal(searchHref({ text: 'arbeidsevne', page: 1 }), '/search?q=arbeidsevne');
	});

	test('writes a search that it has read and written in the same way when it reads it again', () => {
		const written = [
			'',
			'q=arbeidsevne',
			'q=%22rett+til%22+aap&sort=newest&from=2025-01-01&to=2025-06-30&status=page&status=gone&type=a&type=b&lang=nn&prefix=www.nav.no%2Fno%2F&page=3',
			'q=a%26b%3Dc+%E2%80%9Cx%E2%80%9D&status=redirect&prefix=nav.no%2F%3Fx%3D1',
			'sort=oldest&lang=en&page=12',
		];
		for (const queryString of written) {
			assert.equal(queryStringOf(read(queryString).query), queryString);
			assert.equal(queryStringOf(read(queryStringOf(read(queryString).query)).query), queryString);
		}
	});

	test('writes the search that a form sends, with every field, as the short URL', () => {
		assert.equal(
			searchHref(
				read('q=+arbeidsevne+&sort=best&from=&to=&status=page&status=gone&status=redirect&prefix=www.nav.no%2F').query
			),
			'/search?q=arbeidsevne'
		);
	});
});

describe('endsBeforeStart', () => {
	test('tells that a period ends before it starts when its last day is before its first', () => {
		assert.equal(endsBeforeStart({ from: '2026-11-20', to: '2026-11-10' }), true);
		assert.equal(endsBeforeStart({ from: '2026-01-01', to: '2025-12-31' }), true);
	});

	test('tells nothing for a period in order, of one day, or without one of its days', () => {
		assert.equal(endsBeforeStart({ from: '2026-11-10', to: '2026-11-20' }), false);
		assert.equal(endsBeforeStart({ from: '2026-11-20', to: '2026-11-20' }), false);
		assert.equal(endsBeforeStart({ from: '2026-11-20' }), false);
		assert.equal(endsBeforeStart({ to: '2026-11-10' }), false);
	});
});

describe('pastedUrlOf', () => {
	test('returns a text that is a URL on nav.no, without the spaces around it', () => {
		assert.equal(pastedUrlOf('www.nav.no/aap'), 'www.nav.no/aap');
		assert.equal(pastedUrlOf(' nav.no/aap#hvem '), 'nav.no/aap#hvem');
		assert.equal(pastedUrlOf('/aap'), '/aap');
		assert.equal(pastedUrlOf('https://www.nav.no/aap'), 'https://www.nav.no/aap');
	});

	test('returns a text that is a URL on the origin of the archive that it is given', () => {
		assert.equal(pastedUrlOf(' https://www.ekstern.dev.nav.no/aap ', DEV), 'https://www.ekstern.dev.nav.no/aap');
		assert.equal(pastedUrlOf('www.ekstern.dev.nav.no/aap', DEV), 'www.ekstern.dev.nav.no/aap');
		assert.equal(pastedUrlOf('www.nav.no/aap', DEV), 'www.nav.no/aap');
		assert.equal(pastedUrlOf('/aap', DEV), '/aap');
		assert.equal(pastedUrlOf('https://www.ansatt.dev.nav.no/aap', DEV), undefined);
		// Without the origin, it is a URL on another host
		assert.equal(pastedUrlOf('https://www.ekstern.dev.nav.no/aap'), undefined);
	});

	test('returns nothing for a text that is searched for as words', () => {
		assert.equal(pastedUrlOf('nav.no'), undefined);
		assert.equal(pastedUrlOf('aap'), undefined);
		assert.equal(pastedUrlOf('ja/nei'), undefined);
		assert.equal(pastedUrlOf('www.nav.no/aap og dagpenger'), undefined);
		assert.equal(pastedUrlOf('https://example.com/aap'), undefined);
		assert.equal(pastedUrlOf(''), undefined);
	});
});

describe('openHref', () => {
	test('writes the URL of /open, with a date and without one', () => {
		assert.equal(openHref({ url: 'www.nav.no/aap', on: '2026-11-27' }), '/open?url=www.nav.no%2Faap&on=2026-11-27');
		assert.equal(openHref({ url: 'www.nav.no/aap' }), '/open?url=www.nav.no%2Faap');
	});
});
