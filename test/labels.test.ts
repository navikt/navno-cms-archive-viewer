// node:test's test() returns a promise the runner tracks itself
/* oxlint-disable typescript/no-floating-promises */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { fileKind, fileTitle, languageLabel, typeLabel } from '#lib/labels.ts';

describe('typeLabel', () => {
	test('writes the four types of the mockups with their labels', () => {
		assert.equal(typeLabel('no.nav.navno:content-page-with-sidemenus'), 'Product page');
		assert.equal(typeLabel('no.nav.navno:main-article'), 'Article');
		assert.equal(typeLabel('no.nav.navno:large-table'), 'Statistics');
		assert.equal(typeLabel('no.nav.navno:office-page'), 'Office page');
	});

	test('writes any other type with its name in the CMS, with spaces for hyphens and a capital first letter', () => {
		assert.equal(typeLabel('no.nav.navno:situation-page'), 'Situation page');
		assert.equal(typeLabel('no.nav.navno:form-intermediate-step'), 'Form intermediate step');
		assert.equal(typeLabel('portal:page-template'), 'Page template');
		assert.equal(typeLabel('uten-app'), 'Uten app');
	});

	test('has no label without a type', () => {
		assert.equal(typeLabel(undefined), undefined);
		assert.equal(typeLabel(), undefined);
	});
});

describe('languageLabel', () => {
	test('writes the languages of nav.no in words', () => {
		assert.deepEqual(
			['no', 'nb', 'nn', 'en', 'se', 'pl', 'ru', 'uk'].map((lang) => languageLabel(lang)),
			['Bokmål', 'Bokmål', 'Nynorsk', 'English', 'Sami', 'Polish', 'Russian', 'Ukrainian']
		);
	});

	test('writes the code of a language that has no label, and nothing without a language', () => {
		assert.equal(languageLabel('de'), 'de');
		assert.equal(languageLabel(undefined), undefined);
	});
});

describe('fileKind', () => {
	test('writes the kind of a file from the end of its name', () => {
		const kinds: [string, string][] = [
			['tall.pdf', 'PDF'],
			['a.xls', 'Excel'],
			['a.xlsx', 'Excel'],
			['a.xlsm', 'Excel'],
			['a.xlsb', 'Excel'],
			['a.xltx', 'Excel'],
			['a.ods', 'Excel'],
			['a.doc', 'Word'],
			['a.docx', 'Word'],
			['a.dot', 'Word'],
			['a.dotx', 'Word'],
			['a.rtf', 'Word'],
			['a.odt', 'Word'],
			['a.ppt', 'PowerPoint'],
			['a.pptx', 'PowerPoint'],
			['a.pps', 'PowerPoint'],
			['a.ppsx', 'PowerPoint'],
			['a.odp', 'PowerPoint'],
			['a.txt', 'Text'],
		];
		for (const [name, kind] of kinds) assert.equal(fileKind(name), kind, name);
	});

	test('reads the end of a name in capitals as in small letters', () => {
		assert.equal(fileKind('TALL.PDF'), 'PDF');
		assert.equal(fileKind('201908-arbs050.XLSX'), 'Excel');
	});

	test('writes any other ending in capitals', () => {
		assert.equal(fileKind('tall.csv'), 'CSV');
		assert.equal(fileKind('infografikk.PNG'), 'PNG');
		assert.equal(fileKind('arkiv.tar.gz'), 'GZ');
	});

	test('writes a name without an ending as a file', () => {
		assert.equal(fileKind('uten-endelse'), 'File');
		assert.equal(fileKind('punktum.'), 'File');
	});
});

describe('fileTitle', () => {
	test('returns the text of the link', () => {
		assert.equal(
			fileTitle({ text: 'Mottakere av dagpenger. Januar - august 2019 (pdf)', name: 'a.pdf' }),
			'Mottakere av dagpenger. Januar - august 2019 (pdf)'
		);
		assert.equal(fileTitle({ text: 'Skjema (NAV 08-07.04) (pdf)', name: 'a.pdf' }), 'Skjema (NAV 08-07.04) (pdf)');
		assert.equal(fileTitle({ text: ' Tall ', name: 'a.pdf' }), 'Tall');
	});

	test('returns the name when the text has nothing outside one pair of brackets at its end', () => {
		assert.equal(fileTitle({ text: '(xls)', name: 'a.xlsx' }), 'a.xlsx');
		assert.equal(fileTitle({ text: ' (xls) ', name: 'a.xlsx' }), 'a.xlsx');
		assert.equal(fileTitle({ text: '', name: 'tall.pdf' }), 'tall.pdf');
		assert.equal(fileTitle({ text: '  ', name: 'tall.pdf' }), 'tall.pdf');
	});

	test('returns the text when it has brackets that are not at its end, or two pairs', () => {
		assert.equal(fileTitle({ text: '(xls) tabell', name: 'a.xlsx' }), '(xls) tabell');
		assert.equal(fileTitle({ text: '(a)(b)', name: 'a.xlsx' }), '(a)(b)');
	});
});
