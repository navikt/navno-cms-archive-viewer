// node:test's test() returns a promise the runner tracks itself
/* oxlint-disable typescript/no-floating-promises */
// Tests of the HTML of the filter of the type and of the note under the paging, from the built app, against the
// OpenSearch on this machine. They need an archive that the archive of the tests of the search is not: one whose pages
// have only other types than the four that the mockup draws, and that has more pages than the pages of hits can show.
// The tests store such an archive, made here, in four indices with the prefix `viewer-test-app-filters-`, and delete
// them when they are done. `pnpm seed` has to have run first.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { hitsNote } from '#lib/findWording.ts';
import { typeLabel } from '#lib/labels.ts';
import { searchOf } from '#lib/searchUrl.ts';
import { HITS_PER_PAGE } from '@navikt/navno-archive-client';
import { type ArchivePage, documentsOf, pageSnapshot } from '../../sampleArchive.ts';
import { deleteArchive, storeArchive } from '../../opensearch/setUp.ts';
import { inAttribute, startApp } from './startApp.ts';

const PREFIX = 'viewer-test-app-filters-';

// Two types that the mockup doesn't draw, so they are behind "Show all types"
const FORM = 'no.nav.navno:form-details';
const SITUATION = 'no.nav.navno:situation-page';

// More pages than the 10 000 hits that OpenSearch returns. The count of the pages is not exact above 3000, so the
// archive has 500 more.
const PAGE_COUNT = 10_500;

// Makes a key from a number, in the form of a content id in the CMS and a layer.
//
// `keyOf(1)` → `'f0000000-0000-4000-8000-000000000001:no'`
const keyOf = (number: number) => `f0000000-0000-4000-8000-${number.toString(16).padStart(12, '0')}:no`;

// The pages of the archive: one version each, every tenth of the type `situation-page`, and the others `form-details`
const filterPages = (): ArchivePage[] =>
	Array.from({ length: PAGE_COUNT }, (_, index) => ({
		snapshots: [
			pageSnapshot({
				key: keyOf(index + 1),
				number: 1,
				capturedAt: '2025-03-01T09:00:00.000Z',
				cause: 'sweep',
				url: `https://www.nav.no/skjema-${index + 1}`,
				title: `Skjema ${index + 1} - nav.no`,
				body: `<p>Skjema nummer ${index + 1}.</p>`,
				type: index % 10 === 0 ? SITUATION : FORM,
			}),
		],
	}));

let app: Awaited<ReturnType<typeof startApp>>;

before(async () => {
	await storeArchive(PREFIX, documentsOf(filterPages()));
	app = await startApp(PREFIX);
});

after(async () => {
	app.close();
	await deleteArchive(PREFIX);
});

// The HTML of a screen, after it is checked that the server answered 200
const htmlOf = async (path: string) => {
	const response = await app.get(path);
	assert.equal(response.status, 200, `the status of ${path}`);
	return response.text();
};

// The `<input>` of a box of the type, by the value that the form sends
const typeBoxOf = (html: string, value: string) =>
	new RegExp(`<input type="checkbox" name="type" value="${inAttribute(value)}"[^>]*>`).exec(html)?.[0];

// The start tag of "Show all types", which has `open` when it is open
const moreTypesOf = (html: string) => /<details class="filter-more"[^>]*>/.exec(html)?.[0];

describe('the filter of the type, in an archive that has only other types than the four that are drawn', () => {
	test('has the filter, with a box for each type behind "Show all types"', async () => {
		const html = await htmlOf('/search');
		const values = await app.archive.filterValues();

		assert.deepEqual(values.types.toSorted(), [FORM, SITUATION]);
		assert.ok(html.includes('<h2>Type of content</h2>'), 'the heading of the filter');
		assert.ok(html.includes('<summary>Show all types</summary>'));
		for (const type of values.types) {
			assert.ok(typeBoxOf(html, type), `a box for ${type}`);
			assert.ok(html.includes(`${typeBoxOf(html, type)} <span>${typeLabel(type) ?? type}</span>`), type);
		}
	});

	test('has "Show all types" closed when none of its types is ticked', async () => {
		const details = moreTypesOf(await htmlOf('/search'));

		assert.ok(details);
		assert.doesNotMatch(details, /\sopen/);
	});

	test('has "Show all types" open when one of its types is ticked', async () => {
		const html = await htmlOf(`/search?type=${encodeURIComponent(SITUATION)}`);
		const details = moreTypesOf(html);

		assert.ok(details);
		assert.match(details, /\sopen(="")?[\s>]/);
		assert.match(typeBoxOf(html, SITUATION) ?? '', /\schecked(="")?[\s/>]/);
	});
});

describe('the note under the paging', () => {
	test('says that only the first 10 000 hits can be shown, when the search found more pages', async () => {
		const html = await htmlOf('/search');
		const result = await app.archive.search(searchOf(new URLSearchParams()).query);
		const note = hitsNote(result.matchingPages, result.lastPage * HITS_PER_PAGE);

		assert.ok(note !== undefined, `the search found ${result.matchingPages} pages`);
		assert.ok(html.includes(`<p class="paging-note">${note}</p>`), 'the note');
	});

	test('has no note when every hit can be shown', async () => {
		const html = await htmlOf(`/search?type=${encodeURIComponent(SITUATION)}`);

		assert.ok(html.includes('<nav class="paging"'), 'the paging');
		assert.ok(!html.includes('paging-note'));
	});
});
