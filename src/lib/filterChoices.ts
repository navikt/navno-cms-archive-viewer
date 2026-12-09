// The boxes of the filters of screen 2: which boxes each filter has, in which order, with which text, and which are
// ticked. The components of the filters draw them, and a function here decides them, so that the order has a test.
import { languageLabel, typeLabel } from './labels.ts';
import type { PageSummary } from '@navikt/navno-archive-client';

/** A box of a filter: the value that the form sends, the text next to the box, and whether it is ticked. */
export type Choice = { value: string; label: string; checked: boolean };

type Status = PageSummary['status'];

// The boxes of "The page today", in the order that the mockup draws them
const STATUS_LABELS: Record<Status, string> = {
	page: 'On the site now',
	gone: 'Removed',
	redirect: 'Redirects to another page',
};

// The four types that the mockup draws, in its order, before "Show all types"
const DRAWN_TYPES = [
	'no.nav.navno:content-page-with-sidemenus',
	'no.nav.navno:main-article',
	'no.nav.navno:large-table',
	'no.nav.navno:office-page',
];

// Returns a box for each ticked value that the archive doesn't list, with the value as its text, in the order of
// `ticked`.
//
// `tickedOnly(['no'], ['de', 'no'])` → `[{ value: 'de', label: 'de', checked: true }]`
const tickedOnly = (listed: readonly string[], ticked: readonly string[]): Choice[] =>
	ticked.filter((value) => !listed.includes(value)).map((value) => ({ value, label: value, checked: true }));

/**
 * Returns the three boxes of "The page today". All three are ticked when the search has no status, because no status
 * and every status are the same search.
 *
 * @example
 * `statusChoices([])` → `[{ value: 'page', label: 'On the site now', checked: true }, { value: 'gone', label: 'Removed', checked: true }, { value: 'redirect', label: 'Redirects to another page', checked: true }]`
 *
 * `statusChoices(['gone'])` → the same three, with only `gone` ticked
 */
export const statusChoices = (statuses: readonly Status[]): Choice[] =>
	(Object.keys(STATUS_LABELS) as Status[]).map((status) => ({
		value: status,
		label: STATUS_LABELS[status],
		checked: statuses.length === 0 || statuses.includes(status),
	}));

/**
 * Returns the boxes of "Type of content": first the four types that the mockup draws, in its order, when the archive
 * has them, and then the others, which are behind "Show all types", in the order of `types`. A type that is ticked and
 * that the archive doesn't list is last among the others, with its value as its text.
 *
 * @example
 * ```ts
 * typeChoices(['no.nav.navno:form-details', 'no.nav.navno:main-article', 'no.nav.navno:content-page-with-sidemenus'],
 *   ['no.nav.navno:form-details', 'x'])
 * // { drawn: [{ value: 'no.nav.navno:content-page-with-sidemenus', label: 'Product page', checked: false },
 * //     { value: 'no.nav.navno:main-article', label: 'Article', checked: false }],
 * //   others: [{ value: 'no.nav.navno:form-details', label: 'Form details', checked: true },
 * //     { value: 'x', label: 'x', checked: true }] }
 * ```
 *
 * @param types The types that the versions of the archive have, the most used first: `filterValues().types`
 * @param ticked The types of the search
 */
export const typeChoices = (
	types: readonly string[],
	ticked: readonly string[]
): { drawn: Choice[]; others: Choice[] } => {
	const choiceOf = (type: string): Choice => ({
		value: type,
		label: typeLabel(type) ?? type,
		checked: ticked.includes(type),
	});
	return {
		drawn: DRAWN_TYPES.filter((type) => types.includes(type)).map(choiceOf),
		others: [...types.filter((type) => !DRAWN_TYPES.includes(type)).map(choiceOf), ...tickedOnly(types, ticked)],
	};
};

/**
 * Returns the boxes of "Language", in the order of `languages`, each with the language in words. A language that is
 * ticked and that the archive doesn't list is last, with its value as its text.
 *
 * @example
 * `languageChoices(['no', 'nn', 'en'], ['nn'])`
 * → `[{ value: 'no', label: 'Bokmål', checked: false }, { value: 'nn', label: 'Nynorsk', checked: true }, { value: 'en', label: 'English', checked: false }]`
 *
 * `languageChoices(['no'], ['xx'])` → `[{ value: 'no', label: 'Bokmål', checked: false }, { value: 'xx', label: 'xx', checked: true }]`
 *
 * @param languages The languages that the versions of the archive have, the most used first:
 * `filterValues().languages`
 * @param ticked The languages of the search
 */
export const languageChoices = (languages: readonly string[], ticked: readonly string[]): Choice[] => [
	...languages.map((language) => ({
		value: language,
		label: languageLabel(language) ?? language,
		checked: ticked.includes(language),
	})),
	...tickedOnly(languages, ticked),
];
