// node:test's test() returns a promise the runner tracks itself
/* oxlint-disable typescript/no-floating-promises */
// Tests of the answer of `/file/<id>/<name>`, with the sample archive in the fake OpenSearch and a store in memory.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { describe, test } from 'node:test';
import { createArchive, type StoredFile } from '@navikt/navno-archive-client';
import { createBucketFileStore, type FileStore } from '@navikt/navno-archive-client/files';
import { contentDispositionOf, fileAnswer } from '#lib/server/fileAnswer.ts';
import { fakeOpenSearch } from './fakeOpenSearch.ts';
import { documentId, sampleDocuments } from './sampleArchive.ts';

const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const encode = (text: string) => new TextEncoder().encode(text);

const documents = sampleDocuments();
const files = documents['ingestion-files-v1'];
// The records of the article in the sample archive, by name. None of them has `object`.
const sample: Record<string, StoredFile> = Object.fromEntries(
	Object.values(files).map((record) => [String(record.name), record as StoredFile])
);
const PDF = sample['201908-mottakere.pdf'];
const EXCEL = sample['201908-mottakere.xlsx'];
// The file that is not an attachment in the CMS: its id is its URL, longer than an id in OpenSearch can be
const LONG = sample['tall.pdf'];
const MISSING_ID = 'dd43500e-b26c-4b88-bdaf-1038b63c7ef9:missing';

// The bytes of each object, by its name, as the store has them
const objects = new Map<string, Uint8Array<ArrayBuffer>>();

// Adds a record to the sample archive, and its bytes to the store unless `bytes` is undefined
const addFile = (record: Partial<StoredFile> & { id: string; name: string }, bytes?: Uint8Array<ArrayBuffer>) => {
	const sha = record.sha256 ?? sha256(bytes ?? encode(record.name));
	const full: StoredFile = {
		sha256: sha,
		size: bytes?.length ?? 10,
		url: `https://www.nav.no/_/attachment/download/${record.id}/${record.name}`,
		storedAt: '2026-11-27T10:00:01.000Z',
		...record,
	};
	files[documentId(record.id)] = full;
	if (bytes !== undefined)
		objects.set(record.object ?? `files/${sha}${/\.[^.]*$/.exec(record.name)?.[0] ?? ''}`, bytes);
	return full;
};

for (const record of Object.values(sample)) {
	const bytes = encode(`Sample bytes in place of ${record.name}`);
	objects.set(`files/${record.sha256}.${record.name.split('.').at(-1)}`, bytes);
}
const HTML = addFile({ id: 'side', name: 'side.html', mediaType: 'text/html' }, encode('<script>alert(1)</script>'));
const SVG = addFile(
	{ id: 'bilde', name: 'bilde.svg', mediaType: 'image/svg+xml' },
	encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')
);
const LARGE = addFile({ id: 'stor', name: 'stor.pdf', size: 25_000_001 }, encode('%PDF-1.4 large'));
const NORWEGIAN = addFile({ id: 'norsk', name: 'Søknad om støtte – året 2019.pdf' }, encode('%PDF-1.4 norsk'));
const QUOTED = addFile({ id: 'quoted', name: 'a "quoted" name;100%.pdf' }, encode('%PDF-1.4 quoted'));
const WITH_OBJECT = addFile(
	{ id: 'with-object', name: 'x.pdf', object: `files/${'c'.repeat(64)}.bin` },
	encode('%PDF-1.4 with object')
);
const BAD_OBJECT = addFile({ id: 'bad-object', name: 'x.pdf', object: '../secret.txt' });
const NO_BYTES = addFile({ id: 'no-bytes', name: 'x.pdf' });
const WRONG_BYTES = addFile({ id: 'wrong-bytes', name: 'x.pdf', sha256: 'd'.repeat(64) });
objects.set(`files/${'d'.repeat(64)}.pdf`, encode('other bytes'));
const BROKEN = addFile({ id: 'broken', name: 'x.pdf', sha256: 'e'.repeat(64) });
// Files whose names have endings that the CMS allows, and the objects the ingester names them by
const UNUSUAL = (
	[
		['handlingsplan', 'Handlingsplan.2020-2024', '.2020-2024'],
		['vedlegg', 'Vedlegg.Rev_A', '.rev_a'],
		['tabell', 'tabell.årsgjennomsnitt', '.årsgjennomsnitt'],
		['lang', 'x.verylongext1', '.verylongext1'],
	] as const
).map(([id, name, ending]) => {
	const bytes = encode(`The bytes of ${name}`);
	objects.set(`files/${sha256(bytes)}${ending}`, bytes);
	return { record: addFile({ id, name, sha256: sha256(bytes) }), bytes };
});
// Records that name an object outside one ending, each with bytes in the store under that name, or with a name whose
// ending extname() returns as `.` or with a backslash
const NOT_OBJECTS = [
	...[
		`files/${'f'.repeat(64)}./../..`,
		`files/${'f'.repeat(64)}.pdf/../x`,
		`files/${'f'.repeat(64)}..pdf`,
		`files/${'f'.repeat(64)}.`,
		`files/${'f'.repeat(64)}.pd\\f`,
	].map((object, index) => addFile({ id: `not-object-${index}`, name: 'x.pdf', object }, encode(object))),
	addFile({ id: 'ends-with-full-stop', name: 'x.' }, encode('x.')),
	addFile({ id: 'ends-with-backslash', name: 'x.pd\\f' }, encode('x.pd\\f')),
];

const archive = createArchive({
	url: 'http://opensearch.test',
	username: 'user',
	password: 'password',
	fetch: fakeOpenSearch(documents).fetch,
});

// A store in memory, which records each object it is asked for. It throws for the object of `BROKEN`.
const memoryStore = () => {
	const reads: string[] = [];
	const store: FileStore = {
		read: async (object) => {
			reads.push(object);
			if (object === `files/${BROKEN.sha256}.pdf`) throw new Error('The bucket answered 500');
			return objects.get(object);
		},
	};
	return { store, reads };
};

const answer = (id: string, download = false, store: FileStore | undefined = memoryStore().store) =>
	fileAnswer(archive, store, id, { download });

// Asserts the headers that keep a file from running as a page of the viewer, on every answer
const assertSafe = (response: Response) => {
	assert.equal(response.headers.get('content-security-policy'), "sandbox; default-src 'none'");
	assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
};

// Asserts that an answer is the bytes of a file, sent inline or to save
const assertBytes = async (
	response: Response,
	bytes: Uint8Array,
	kind: 'inline' | 'attachment',
	disposition: string
) => {
	assert.equal(response.status, 200);
	assert.equal(
		response.headers.get('content-type'),
		kind === 'inline' ? 'application/pdf' : 'application/octet-stream'
	);
	assert.equal(response.headers.get('content-disposition'), disposition);
	assert.equal(response.headers.get('cache-control'), 'private, max-age=86400');
	assertSafe(response);
	assert.deepEqual(new Uint8Array(await response.arrayBuffer()), bytes);
};

// Asserts that an answer is one sentence as plain text
const assertSentence = async (response: Response, status: number, text: string) => {
	assert.equal(response.status, status);
	assert.equal(response.headers.get('content-type'), 'text/plain; charset=utf-8');
	assert.equal(response.headers.get('cache-control'), 'no-store');
	assert.equal(response.headers.get('content-disposition'), null);
	assertSafe(response);
	assert.equal(await response.text(), text);
};

describe('the name of a file in content-disposition', () => {
	test('is written as it is when it is printable ASCII without a quote, a backslash or a percent sign', () => {
		assert.equal(
			contentDispositionOf('attachment', '201908-arbs050-mottakere-av-dagpenger-tiltakspenger-ventelonn.en-maaned.pdf'),
			'attachment; filename="201908-arbs050-mottakere-av-dagpenger-tiltakspenger-ventelonn.en-maaned.pdf"'
		);
		assert.equal(contentDispositionOf('inline', 'tall.pdf'), 'inline; filename="tall.pdf"');
	});

	test('is written in ASCII, and as it is in filename*, when it has a Norwegian letter or a dash', () => {
		assert.equal(
			contentDispositionOf('attachment', 'Søknad om støtte – året 2019.pdf'),
			'attachment; filename="Soknad om stotte _ aret 2019.pdf"; filename*=UTF-8\'\'S%C3%B8knad%20om%20st%C3%B8tte%20%E2%80%93%20%C3%A5ret%202019.pdf'
		);
		assert.equal(
			contentDispositionOf('attachment', 'ÆØÅ æ.pdf'),
			'attachment; filename="AeOA ae.pdf"; filename*=UTF-8\'\'%C3%86%C3%98%C3%85%20%C3%A6.pdf'
		);
	});

	test('writes a decomposed å as a', () => {
		assert.match(contentDispositionOf('attachment', 'året.pdf'), /^attachment; filename="aret\.pdf"; filename\*=/);
	});

	test('replaces a quote, a backslash, a percent sign and a control character in filename', () => {
		assert.equal(
			contentDispositionOf('attachment', 'a "quoted" name;100%.pdf'),
			'attachment; filename="a _quoted_ name;100_.pdf"; filename*=UTF-8\'\'a%20%22quoted%22%20name%3B100%25.pdf'
		);
		assert.equal(
			contentDispositionOf('inline', 'a\\b\tc.pdf'),
			'inline; filename="a_b_c.pdf"; filename*=UTF-8\'\'a%5Cb%09c.pdf'
		);
	});

	test("encodes ', (, ) and * in filename*", () => {
		assert.equal(
			contentDispositionOf('attachment', "Ås (v2) 'x'*.pdf"),
			"attachment; filename=\"As (v2) 'x'*.pdf\"; filename*=UTF-8''%C3%85s%20%28v2%29%20%27x%27%2A.pdf"
		);
	});
});

describe('the answer of a file', () => {
	test('sends a PDF inline as application/pdf, under the name of the record', async () => {
		await assertBytes(
			await answer(PDF.id),
			encode('Sample bytes in place of 201908-mottakere.pdf'),
			'inline',
			'inline; filename="201908-mottakere.pdf"'
		);
	});

	test('sends a PDF to save with download', async () => {
		await assertBytes(
			await answer(PDF.id, true),
			encode('Sample bytes in place of 201908-mottakere.pdf'),
			'attachment',
			'attachment; filename="201908-mottakere.pdf"'
		);
	});

	test('sends an Excel file to save, as application/octet-stream, also without download', async () => {
		for (const download of [false, true]) {
			// oxlint-disable-next-line no-await-in-loop -- one case at a time
			await assertBytes(
				// oxlint-disable-next-line no-await-in-loop -- as above
				await answer(EXCEL.id, download),
				encode('Sample bytes in place of 201908-mottakere.xlsx'),
				'attachment',
				'attachment; filename="201908-mottakere.xlsx"'
			);
		}
	});

	test('never sends an HTML or an SVG file inline, or with its own content type', async () => {
		for (const [record, download] of [
			[HTML, false],
			[HTML, true],
			[SVG, false],
			[SVG, true],
		] as const) {
			// oxlint-disable-next-line no-await-in-loop -- one case at a time
			const response = await answer(record.id, download);
			assert.equal(response.status, 200);
			assert.equal(response.headers.get('content-type'), 'application/octet-stream', record.name);
			assert.equal(response.headers.get('content-disposition'), `attachment; filename="${record.name}"`);
			assertSafe(response);
		}
	});

	test('sends a PDF over 25 000 000 bytes to save', async () => {
		await assertBytes(
			await answer(LARGE.id),
			encode('%PDF-1.4 large'),
			'attachment',
			'attachment; filename="stor.pdf"'
		);
	});

	test('sends a file whose id is longer than an id in OpenSearch can be', async () => {
		await assertBytes(
			await answer(LONG.id),
			encode('Sample bytes in place of tall.pdf'),
			'inline',
			'inline; filename="tall.pdf"'
		);
	});

	test('writes a name with other characters in filename*', async () => {
		assert.equal(
			(await answer(NORWEGIAN.id)).headers.get('content-disposition'),
			contentDispositionOf('inline', 'Søknad om støtte – året 2019.pdf')
		);
		assert.equal(
			(await answer(QUOTED.id, true)).headers.get('content-disposition'),
			contentDispositionOf('attachment', 'a "quoted" name;100%.pdf')
		);
	});

	test('reads the object that the record names, and the name that the ingester gives it otherwise', async () => {
		const { store, reads } = memoryStore();
		assert.equal((await answer(WITH_OBJECT.id, false, store)).status, 200);
		assert.equal((await answer(PDF.id, false, store)).status, 200);
		assert.deepEqual(reads, [`files/${'c'.repeat(64)}.bin`, `files/${PDF.sha256}.pdf`]);
	});

	// Found by a review of step 6: such a file was answered with 404, and the archive had its bytes
	test('sends a file whose name has an ending of any length, with any letter or sign', async () => {
		const { store, reads } = memoryStore();
		for (const { record, bytes } of UNUSUAL) {
			// oxlint-disable-next-line no-await-in-loop -- one file at a time
			const response = await answer(record.id, false, store);
			// oxlint-disable-next-line no-await-in-loop -- as above
			await assertBytes(response, bytes, 'attachment', contentDispositionOf('attachment', record.name));
		}
		assert.deepEqual(reads, [
			`files/${UNUSUAL[0]?.record.sha256}.2020-2024`,
			`files/${UNUSUAL[1]?.record.sha256}.rev_a`,
			`files/${UNUSUAL[2]?.record.sha256}.årsgjennomsnitt`,
			`files/${UNUSUAL[3]?.record.sha256}.verylongext1`,
		]);
	});
});

describe('the answer when there are no bytes to send', () => {
	test('is 503 when the viewer has no store, before the archive is asked', async () => {
		const openSearch = fakeOpenSearch(documents);
		const reader = createArchive({
			url: 'http://opensearch.test',
			username: 'u',
			password: 'p',
			fetch: openSearch.fetch,
		});

		await assertSentence(
			await fileAnswer(reader, undefined, PDF.id, { download: false }),
			503,
			"Files can't be opened in this copy of the viewer."
		);
		assert.equal(openSearch.requests.length, 0);
	});

	test('is 404 when the archive has no record of the file, and the store is not read', async () => {
		const { store, reads } = memoryStore();
		await assertSentence(
			await answer(MISSING_ID, false, store),
			404,
			"The archive doesn't have this file. The page linked to it, and the archive has only the link."
		);
		assert.deepEqual(reads, []);
	});

	test('is 404 when the store has no bytes under the object', async () => {
		await assertSentence(await answer(NO_BYTES.id), 404, 'The archive has a record of this file, but not its bytes.');
	});

	test('is 404 when the record names an object outside the store, which is not read', async (t) => {
		const logged = t.mock.method(console, 'error', () => {});
		const { store, reads } = memoryStore();

		await assertSentence(
			await answer(BAD_OBJECT.id, false, store),
			404,
			'The archive has a record of this file, but not its bytes.'
		);
		assert.deepEqual(reads, []);
		assert.match(String(logged.mock.calls[0]?.arguments[0]), /names the object \.\.\/secret\.txt/);
	});

	test('is 404 when the object has a slash, a backslash, a second full stop or an empty ending, and nothing is read', async (t) => {
		t.mock.method(console, 'error', () => {});
		const { store, reads } = memoryStore();
		for (const record of NOT_OBJECTS) {
			// oxlint-disable-next-line no-await-in-loop -- one record at a time
			const response = await answer(record.id, false, store);
			assert.equal(response.status, 404, record.object ?? record.name);
		}
		assert.deepEqual(reads, []);
	});

	test('is 500 when the bytes have another SHA-256 than the record, and logs both', async (t) => {
		const logged = t.mock.method(console, 'error', () => {});

		await assertSentence(
			await answer(WRONG_BYTES.id),
			500,
			"The bytes in the archive don't match the checksum of this file."
		);
		assert.equal(logged.mock.callCount(), 1);
		assert.match(
			String(logged.mock.calls[0]?.arguments[0]),
			new RegExp(`has the SHA-256 ${sha256(encode('other bytes'))}, and the record ${'d'.repeat(64)}`)
		);
	});

	test('is 502 when the store can not be read, and logs why', async (t) => {
		const logged = t.mock.method(console, 'error', () => {});

		await assertSentence(
			await answer(BROKEN.id),
			502,
			'The files of the archive could not be reached. Try again in a minute.'
		);
		assert.match(String(logged.mock.calls[0]?.arguments[0]), /The bucket answered 500/);
	});

	// Without the timeout of the read, the request of this test never ends, and the test is ended by its own timeout
	test('is 502 when the bucket does not answer within the timeout', { timeout: 2000 }, async (t) => {
		const logged = t.mock.method(console, 'error', () => {});
		// A metadata server that answers, and a bucket that never answers, until the request is given up
		const fetch = (async (url: string | URL, init?: RequestInit) =>
			String(url).startsWith('http://metadata.test')
				? Response.json({ access_token: 'ya29.token', expires_in: 3600 })
				: new Promise<Response>((_, reject) => {
						init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
					})) as typeof globalThis.fetch;
		const store = createBucketFileStore({
			bucket: 'b-test',
			fetch,
			timeout: 50,
			tokenUrl: 'http://metadata.test/token',
			storageOrigin: 'http://storage.test',
		});

		await assertSentence(
			await answer(PDF.id, false, store),
			502,
			'The files of the archive could not be reached. Try again in a minute.'
		);
		assert.match(String(logged.mock.calls[0]?.arguments[0]), /^TimeoutError: /);
	});

	test('lets an error of the archive through, for SvelteKit to answer 500', async () => {
		const broken = { file: async () => Promise.reject(new Error('OpenSearch answered 500')) };
		await assert.rejects(
			fileAnswer(broken, memoryStore().store, PDF.id, { download: false }),
			/OpenSearch answered 500/
		);
	});
});
