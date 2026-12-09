// node:test's test() returns a promise the runner tracks itself
/* oxlint-disable typescript/no-floating-promises */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { languageChoices, statusChoices, typeChoices } from '#lib/filterChoices.ts';

const PRODUCT = 'no.nav.navno:content-page-with-sidemenus';
const ARTICLE = 'no.nav.navno:main-article';
const TABLE = 'no.nav.navno:large-table';
const OFFICE = 'no.nav.navno:office-page';
const FORM = 'no.nav.navno:form-details';

describe('statusChoices', () => {
	test('ticks all three boxes for a search without a status', () => {
		assert.deepEqual(statusChoices([]), [
			{ value: 'page', label: 'On the site now', checked: true },
			{ value: 'gone', label: 'Removed', checked: true },
			{ value: 'redirect', label: 'Redirects to another page', checked: true },
		]);
	});

	test('ticks the statuses of the search only', () => {
		assert.deepEqual(
			statusChoices(['gone', 'redirect']).map(({ value, checked }) => [value, checked]),
			[
				['page', false],
				['gone', true],
				['redirect', true],
			]
		);
	});
});

describe('typeChoices', () => {
	test('puts the four drawn types first, in the order of the mockup, and the others after, the most used first', () => {
		const { drawn, others } = typeChoices([FORM, ARTICLE, 'no.nav.navno:guide-page', OFFICE, TABLE, PRODUCT], []);

		assert.deepEqual(
			drawn.map(({ label }) => label),
			['Product page', 'Article', 'Statistics', 'Office page']
		);
		assert.deepEqual(
			others.map(({ value, label }) => [value, label]),
			[
				[FORM, 'Form details'],
				['no.nav.navno:guide-page', 'Guide page'],
			]
		);
	});

	test('leaves out a drawn type that the archive does not have', () => {
		assert.deepEqual(
			typeChoices([ARTICLE, PRODUCT], []).drawn.map(({ value }) => value),
			[PRODUCT, ARTICLE]
		);
	});

	test('ticks the types of the search, and adds a ticked type that the archive does not list, with its value', () => {
		const { drawn, others } = typeChoices([PRODUCT, FORM], [FORM, TABLE]);

		assert.deepEqual(drawn, [{ value: PRODUCT, label: 'Product page', checked: false }]);
		assert.deepEqual(others, [
			{ value: FORM, label: 'Form details', checked: true },
			{ value: TABLE, label: TABLE, checked: true },
		]);
	});

	test('has no boxes for an archive without types', () => {
		assert.deepEqual(typeChoices([], []), { drawn: [], others: [] });
	});
});

describe('languageChoices', () => {
	test('has a box for each language in its order, with the language in words', () => {
		assert.deepEqual(languageChoices(['no', 'nn', 'en'], ['nn']), [
			{ value: 'no', label: 'Bokmål', checked: false },
			{ value: 'nn', label: 'Nynorsk', checked: true },
			{ value: 'en', label: 'English', checked: false },
		]);
	});

	test('adds a ticked language that the archive does not list, last, with its value', () => {
		assert.deepEqual(languageChoices(['no'], ['xx']), [
			{ value: 'no', label: 'Bokmål', checked: false },
			{ value: 'xx', label: 'xx', checked: true },
		]);
	});
});
