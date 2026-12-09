// node:test's test() returns a promise the runner tracks itself
/* oxlint-disable typescript/no-floating-promises */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canPreview, MAX_PREVIEW_BYTES } from '#lib/files.ts';

test('previews a PDF of up to 25 000 000 bytes, and not one byte more', () => {
	assert.equal(MAX_PREVIEW_BYTES, 25_000_000);
	assert.equal(canPreview({ name: 'tall.pdf', size: 25_000_000 }), true);
	assert.equal(canPreview({ name: 'tall.pdf', size: 25_000_001 }), false);
});

test('reads the ending of the name in any case', () => {
	assert.equal(canPreview({ name: 'tall.PDF', size: 676 }), true);
	assert.equal(canPreview({ name: 'Tall.Pdf', size: 676 }), true);
});

test('previews no other kind of file, and no file without an ending', () => {
	for (const name of ['side.html', 'bilde.svg', 'tall.xlsx', 'tekst.txt', 'pdf', 'tall.pdf.html', 'tallpdf']) {
		assert.equal(canPreview({ name, size: 50 }), false, name);
	}
});
