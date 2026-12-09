// node:test's test() returns a promise the runner tracks itself
/* oxlint-disable typescript/no-floating-promises */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { pdfNameOf } from '#lib/pdfName.ts';

describe('pdfNameOf', () => {
	test('names the PDF by the path of the URL, and the date and the time of day in Norway', () => {
		assert.equal(pdfNameOf('https://www.nav.no/aap', '2026-11-03T15:07:37.045Z'), 'aap_2026-11-03_1607.pdf');
	});

	test('writes each slash of the path as a hyphen', () => {
		assert.equal(
			pdfNameOf(
				'https://www.nav.no/start/soknad-tilleggstonader-stotte-til-reise-til-samling/nn',
				'2026-06-30T22:30:00.000Z'
			),
			'start-soknad-tilleggstonader-stotte-til-reise-til-samling-nn_2026-07-01_0030.pdf'
		);
	});

	test('keeps the last 60 characters of a long path, from the start of a word', () => {
		assert.equal(
			pdfNameOf(
				'https://www.nav.no/no/nav-og-samfunn/statistikk/arbeidssokere-og-stillinger-statistikk/helt-ledige/personer-registrert-som-arbeidstaker.201901-til-202003.antall-og-prosent',
				'2021-01-05T07:00:00.000Z'
			),
			'som-arbeidstaker-201901-til-202003-antall-og-prosent_2021-01-05_0800.pdf'
		);
	});

	test('keeps a path of 60 characters as it is', () => {
		const path = `${'a'.repeat(29)}-${'b'.repeat(30)}`;
		assert.equal(path.length, 60);

		assert.equal(pdfNameOf(`https://www.nav.no/${path}`, '2025-01-15T11:00:00.000Z'), `${path}_2025-01-15_1200.pdf`);
	});

	test('leaves out the first word of a path of 61 characters, which the last 60 start inside of', () => {
		const path = `${'a'.repeat(30)}-${'b'.repeat(30)}`;
		assert.equal(path.length, 61);

		assert.equal(
			pdfNameOf(`https://www.nav.no/${path}`, '2025-01-15T11:00:00.000Z'),
			`${'b'.repeat(30)}_2025-01-15_1200.pdf`
		);
	});

	test('keeps the whole last 60 characters of a long path when they start at a word', () => {
		const path = `${'a'.repeat(10)}-${'b'.repeat(29)}-${'c'.repeat(30)}`;
		assert.equal(path.length, 71);

		assert.equal(
			pdfNameOf(`https://www.nav.no/${path}`, '2025-01-15T11:00:00.000Z'),
			`${'b'.repeat(29)}-${'c'.repeat(30)}_2025-01-15_1200.pdf`
		);
	});

	test('keeps the last 60 characters of one word that is longer', () => {
		assert.equal(
			pdfNameOf(`https://www.nav.no/${'a'.repeat(70)}`, '2025-01-15T11:00:00.000Z'),
			`${'a'.repeat(60)}_2025-01-15_1200.pdf`
		);
	});

	test('decodes the path, and writes æ, ø and å as ae, o and a', () => {
		assert.equal(
			pdfNameOf('https://www.nav.no/s%C3%B8knad-%C3%A5rsak', '2025-07-01T11:00:00.000Z'),
			'soknad-arsak_2025-07-01_1300.pdf'
		);
		assert.equal(
			pdfNameOf('https://www.nav.no/%C3%86rlig-S%C3%A6r', '2025-07-01T11:00:00.000Z'),
			'aerlig-saer_2025-07-01_1300.pdf'
		);
	});

	test('writes a run of other characters as one hyphen, and leaves none at either end', () => {
		assert.equal(
			pdfNameOf('https://www.nav.no/Hva_er%20(AAP)%3F/', '2025-07-01T11:00:00.000Z'),
			'hva-er-aap_2025-07-01_1300.pdf'
		);
	});

	test('writes a % that is not an escape as a hyphen', () => {
		assert.equal(pdfNameOf('https://www.nav.no/a%zz', '2025-07-01T11:00:00.000Z'), 'a-zz_2025-07-01_1300.pdf');
	});

	test('names the front page nav-no', () => {
		assert.equal(pdfNameOf('https://www.nav.no/', '2025-03-01T11:00:00.000Z'), 'nav-no_2025-03-01_1200.pdf');
	});

	test('leaves out the query string and the fragment', () => {
		assert.equal(
			pdfNameOf('https://www.nav.no/sok?ord=aap#treff', '2025-07-01T11:00:00.000Z'),
			'sok_2025-07-01_1300.pdf'
		);
	});

	test('writes midnight in Norway as 0000 on the day that starts then, in summer and in winter', () => {
		assert.equal(pdfNameOf('https://www.nav.no/aap', '2026-06-30T22:00:00.000Z'), 'aap_2026-07-01_0000.pdf');
		assert.equal(pdfNameOf('https://www.nav.no/aap', '2026-01-14T23:00:00.000Z'), 'aap_2026-01-15_0000.pdf');
	});
});
