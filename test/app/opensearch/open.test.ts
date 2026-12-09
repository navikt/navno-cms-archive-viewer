// node:test's test() returns a promise the runner tracks itself
/* oxlint-disable typescript/no-floating-promises */
// Tests of the HTML of "Open a historical page", screen 3, from the built app, against the OpenSearch on this machine.
// They store the archive of the tests of `openByUrl()`, `urlArchive.ts`, in four indices with the prefix
// `viewer-test-app-open-`, and delete them when they are done. The answers were computed with `openAnswerOf()` from
// the documents of that archive. The tests compare the HTML with `answerText()` of what `openByUrl()` returns.
// `pnpm seed` has to have run first.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { type AnswerText, answerText, notADate } from '#lib/findWording.ts';
import { dateOf } from '#lib/format.ts';
import { deleteArchive, storeArchive } from '../../opensearch/setUp.ts';
import { urlDocuments } from '../../opensearch/urlArchive.ts';
import { countOf, inAttribute, startApp, textOf } from './startApp.ts';

const PREFIX = 'viewer-test-app-open-';

let app: Awaited<ReturnType<typeof startApp>>;

before(async () => {
	await storeArchive(PREFIX, urlDocuments());
	app = await startApp(PREFIX);
});

after(async () => {
	app.close();
	await deleteArchive(PREFIX);
});

// The URL of screen 3 for a URL and a date as they are typed
const openPath = (url: string, on?: string) =>
	`/open?${new URLSearchParams(on === undefined ? { url } : { url, on }).toString()}`;

// The HTML of screen 3, after it is checked that the server answered 200
const htmlOf = async (url: string, on?: string) => {
	const response = await app.get(openPath(url, on));
	assert.equal(response.status, 200, `the status for ${url} on ${on}`);
	return response.text();
};

// What `answerText()` writes for the answer of the reader to a URL and a date as they are typed
const expectedOf = async (url: string, on?: string) => {
	const date = on === undefined ? undefined : dateOf(on);
	const answer = await app.archive.openByUrl(date === undefined ? { url } : { url, on: date });
	assert.notEqual(answer.answer, 'page');
	if (answer.answer === 'page') throw new Error('The answer is a page');
	return answerText(answer, await app.archive.coverage());
};

// The box of the answer: from its start to the end of the card
const answerOf = (html: string) => html.slice(html.indexOf('<div class="answer'), html.indexOf('</section>'));

// Asserts that the box of the answer has the tone, the heading, the text with its runs, and the links of an answer
const assertAnswer = (html: string, expected: AnswerText) => {
	const box = answerOf(html);

	assert.ok(box.startsWith(expected.tone === 'info' ? '<div class="answer answer-info">' : '<div class="answer">'));
	assert.equal(textOf(/<h2[^>]*>([\s\S]*?)<\/h2>/.exec(box)?.[1] ?? ''), expected.heading);
	assert.equal(textOf(/<p[^>]*>([\s\S]*?)<\/p>/.exec(box)?.[1] ?? ''), expected.body.map((run) => run.text).join(''));
	for (const run of expected.body.filter((part) => part.mono))
		assert.ok(box.includes(`<span class="mono">${run.text}</span>`));
	assert.deepEqual(
		[...box.matchAll(/<a class="([^"]+)" href="([^"]+)"([^>]*)>([^<]*)<\/a>/g)].map(([, kind, href, rest, label]) => ({
			kind,
			href,
			external: rest === ' rel="external"',
			label,
		})),
		expected.actions.map((action) => ({
			kind: action.dark ? 'dark-link' : 'button',
			href: inAttribute(action.href),
			// A link to a site outside the viewer, which is the old CMS archive, has `rel="external"`, and no other link has
			external: action.external === true,
			label: action.label,
		}))
	);
};

describe('a URL that a page had on the date', () => {
	test('redirects to the page as it is now without a date, and to the page on the date with one', async () => {
		const now = await app.get(openPath('www.nav.no/x'));
		const then = await app.get(openPath('www.nav.no/x', '01.06.2021'));

		assert.equal(now.status, 307);
		assert.equal(now.headers.get('location'), '/page/b:no');
		assert.equal(then.status, 307);
		assert.equal(then.headers.get('location'), '/page/a:no?on=2021-06-01');
	});
});

describe('the answers that are not a page', () => {
	test('has the form with what was typed, under the heading of the screen, and the answer `never`', async () => {
		const html = await htmlOf('www.nav.no/finnes-ikke');
		const expected = await expectedOf('www.nav.no/finnes-ikke');

		assert.equal(countOf(html, '<main'), 1);
		assert.equal(countOf(html, '<h1'), 1);
		assert.match(html, /<h1 class="open-heading">Open a historical page(<!---->)?<\/h1>/);
		assert.ok(html.includes('<title>Open a historical page · CMS archive</title>'));
		assert.ok(html.includes('value="www.nav.no/finnes-ikke"'));
		assert.ok(
			html.includes('<form class="top-search" method="get" action="/search" role="search">'),
			'the search field of the top bar, which searches'
		);
		assert.equal(expected.heading, 'The archive has no page that has had this URL.');
		assertAnswer(html, expected);
		assert.ok(expected.actions.some((action) => action.external));
	});

	test('has the answer `before-first`, with the first version and its link', async () => {
		const html = await htmlOf('www.nav.no/x', '01.06.2019');
		const expected = await expectedOf('www.nav.no/x', '01.06.2019');

		assert.ok(html.includes('value="01.06.2019"'));
		assertAnswer(html, expected);
		assert.equal(expected.body[0]?.text, 'The first version of Side A in the archive is from 10 January 2020.');
		assert.equal(expected.actions[0]?.href, '/page/a:no/2020-01-10T08:00:00.000Z');
	});

	test('has the answer `other-url` when the page had the URL until the date, and has the same URL now', async () => {
		const html = await htmlOf('www.nav.no/gammel', '27.11.2026');
		const expected = await expectedOf('www.nav.no/gammel', '27.11.2026');

		assert.equal(expected.tone, 'info');
		assert.equal(
			expected.body.map((run) => run.text).join(''),
			'Side C had this URL until 4 February 2024. After that it is at www.nav.no/ny. The history follows the page, not the URL.'
		);
		assertAnswer(html, expected);
	});

	test('has the answer `other-url` when the page got the URL after the date', async () => {
		const html = await htmlOf('www.nav.no/ny', '01.06.2021');
		const expected = await expectedOf('www.nav.no/ny', '01.06.2021');

		assert.equal(
			expected.body.map((run) => run.text).join(''),
			'Side C got this URL on 4 February 2024. On 1 June 2021 it was at www.nav.no/gammel. The history follows the page, not the URL.'
		);
		assertAnswer(html, expected);
	});

	test('has the answer `other-url` when the page moved to the URL at a time that the archive does not have', async () => {
		const html = await htmlOf('www.nav.no/flyttet-til', '01.06.2020');
		const expected = await expectedOf('www.nav.no/flyttet-til', '01.06.2020');

		assert.match(expected.body[0]?.text ?? '', /^Side Q moved to this URL at a time that the archive does not have\./);
		assertAnswer(html, expected);
	});

	test('says that a date is not a date, with both fields as they were typed', async () => {
		const html = await htmlOf('www.nav.no/x', '31.02.2026');
		const message = notADate('31.02.2026');

		assertAnswer(html, { tone: 'plain', heading: message.heading, body: [{ text: message.body }], actions: [] });
		assert.ok(html.includes('value="www.nav.no/x"'));
		assert.ok(html.includes('value="31.02.2026" aria-invalid="true" aria-describedby="not-a-date date-hint"/>'));
		// The heading and the text of the answer are what the field names with `aria-describedby`
		assert.equal(textOf(/<h2 id="not-a-date">([\s\S]*?)<\/h2>/.exec(html)?.[1] ?? ''), message.heading);
		assert.equal(textOf(/<p id="date-hint">([\s\S]*?)<\/p>/.exec(html)?.[1] ?? ''), message.body);
	});
});
