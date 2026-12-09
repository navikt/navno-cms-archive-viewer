// The words for what the archive has as codes: the type of content in the CMS, the language of a page, and the kind
// of a file. Screen 4 shows them in the line under the title of a page, and the Files tab shows the kind of a file.
// The search of step 4 filters on the type of content with the same labels.

// The types that the mockups have a label for. Any other type has the name it has in the CMS. The 28 types that are
// pages are `contentTypesInSitemap` in `lib/contenttype-lists.ts` of nav-enonicxp. The mockups also have "Office
// page", which the name of `no.nav.navno:office-page` gives without a label here.
const TYPE_LABELS: Record<string, string> = {
	'no.nav.navno:content-page-with-sidemenus': 'Product page',
	'no.nav.navno:main-article': 'Article',
	'no.nav.navno:large-table': 'Statistics',
};

/**
 * Writes the type of content of a page in words. Three types have the label of the mockups. Any other type has the
 * name it has in the CMS, with spaces for hyphens and a capital first letter, which gives the fourth label of the
 * mockups, "Office page". Undefined when there is no type.
 *
 * @example
 * `typeLabel('no.nav.navno:content-page-with-sidemenus')` → `'Product page'`
 *
 * `typeLabel('no.nav.navno:form-intermediate-step')` → `'Form intermediate step'`
 */
export const typeLabel = (type?: string): string | undefined => {
	if (type === undefined) return undefined;
	const known = TYPE_LABELS[type];
	if (known) return known;
	// The name of a type in the CMS comes after the name of the app, `no.nav.navno:`
	const words = type.slice(type.lastIndexOf(':') + 1).replaceAll('-', ' ');
	return `${words.charAt(0).toUpperCase()}${words.slice(1)}`;
};

// The languages that nav.no has pages in. `no` is the code that the frontend writes for bokmål.
const LANGUAGE_LABELS: Record<string, string> = {
	no: 'Bokmål',
	nb: 'Bokmål',
	nn: 'Nynorsk',
	en: 'English',
	se: 'Sami',
	pl: 'Polish',
	ru: 'Russian',
	uk: 'Ukrainian',
};

/**
 * Writes the language of a page in words, or the code of the language when it has no label. Undefined when there is
 * no language.
 *
 * @example
 * `languageLabel('no')` → `'Bokmål'`
 *
 * `languageLabel('de')` → `'de'`
 */
export const languageLabel = (lang?: string): string | undefined =>
	lang === undefined ? undefined : (LANGUAGE_LABELS[lang] ?? lang);

// The kinds of file whose label is not the ending in capitals: `pdf` is `PDF` without a label here
const FILE_KINDS: Record<string, string> = {
	xls: 'Excel',
	xlsx: 'Excel',
	xlsm: 'Excel',
	xlsb: 'Excel',
	xltx: 'Excel',
	ods: 'Excel',
	doc: 'Word',
	docx: 'Word',
	dot: 'Word',
	dotx: 'Word',
	rtf: 'Word',
	odt: 'Word',
	ppt: 'PowerPoint',
	pptx: 'PowerPoint',
	pps: 'PowerPoint',
	ppsx: 'PowerPoint',
	odp: 'PowerPoint',
	txt: 'Text',
};

/**
 * Writes the kind of a file, from the end of its name. An ending without a label is written in capitals, and a name
 * without an ending is a `'File'`.
 *
 * @example
 * `fileKind('201908-arbs050.xlsx')` → `'Excel'`
 *
 * `fileKind('infografikk.PNG')` → `'PNG'`
 *
 * `fileKind('uten-endelse')` → `'File'`
 */
export const fileKind = (name: string): string => {
	const dot = name.lastIndexOf('.');
	const ending = dot === -1 ? '' : name.slice(dot + 1).toLowerCase();
	if (!ending) return 'File';
	return FILE_KINDS[ending] ?? ending.toUpperCase();
};

/**
 * Returns the title of a file in a list: the text of its link, or its name when the text has nothing outside one pair
 * of brackets at its end.
 *
 * @example
 * `fileTitle({ text: 'Mottakere av dagpenger. Januar - august 2019 (pdf)', name: 'a.pdf' })` → `'Mottakere av dagpenger. Januar - august 2019 (pdf)'`
 *
 * `fileTitle({ text: '(xls)', name: 'a.xlsx' })` → `'a.xlsx'`
 *
 * `fileTitle({ text: '', name: 'tall.pdf' })` → `'tall.pdf'`
 */
export const fileTitle = ({ text, name }: { text: string; name: string }): string => {
	const words = text.trim();
	// A link of the frontend often ends with the kind of the file in brackets, as "(pdf)", and some links have nothing
	// else. `words` starts with a character that is not a space, so what is left is empty or starts with that character.
	return words.replace(/\([^()]*\)$/, '') === '' ? name : words;
};
