// node:test's test() returns a promise the runner tracks itself
/* oxlint-disable typescript/no-floating-promises */
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { createDirectoryFileStore, fileStoreFor } from '#lib/server/fileStore.ts';

const SHA = 'faaa005a2ca53360e989d6b9be54758f4dd13af3200060de95b2f7df339d91bb';
const OBJECT = `files/${SHA}.pdf`;
const BYTES = new TextEncoder().encode('%PDF-1.4 the bytes of a PDF');
// Names that could name another file or another object, each with an ending that is not one ending
const NOT_OBJECTS = [
	`files/${SHA}./../..`,
	`files/${SHA}.pdf/../x`,
	`files/${SHA}..pdf`,
	`files/${SHA}.`,
	`files/${SHA}.pd\\f`,
	`files/${SHA}.pdf/`,
	`files/${SHA}.p\0f`,
	`files/${SHA}.pdf\n`,
];

let dir = '';
before(async () => {
	dir = await mkdtemp(join(tmpdir(), 'viewer-file-store-'));
	await mkdir(join(dir, 'files'));
	await writeFile(join(dir, OBJECT), BYTES);
	// A directory where an object would be, which can't be read as a file
	await mkdir(join(dir, 'files', `${'1'.repeat(64)}.pdf`));
	// A file outside `files/`, which no name of an object reaches
	await writeFile(join(dir, 'secret.txt'), 'not a file of the archive');
	// Files that a name in another form than OBJECT_NAME would read, if the store read it
	for (const path of [`${SHA}..pdf`, `${SHA}.`, `${SHA}.pd\\f`, 'x']) {
		// oxlint-disable-next-line no-await-in-loop -- a few small files
		await writeFile(join(dir, 'files', path), BYTES);
	}
	// An object under another directory than `files/`
	await mkdir(join(dir, 'copy', 'files'), { recursive: true });
	await writeFile(join(dir, 'copy', OBJECT), BYTES);
});
after(() => rm(dir, { recursive: true, force: true }));

describe('the store in a directory', () => {
	test('returns the bytes of an object', async () => {
		assert.deepEqual(await createDirectoryFileStore({ dir }).read(OBJECT), BYTES);
	});

	test('returns undefined for an object that is not there', async () => {
		assert.equal(await createDirectoryFileStore({ dir }).read(`files/${'0'.repeat(64)}.pdf`), undefined);
		assert.equal(await createDirectoryFileStore({ dir: join(dir, 'no-such-dir') }).read(OBJECT), undefined);
	});

	test('throws when the object can not be read', async () => {
		await assert.rejects(createDirectoryFileStore({ dir }).read(`files/${'1'.repeat(64)}.pdf`), { code: 'EISDIR' });
	});

	test('throws for a name that is not the name of an object, and reads nothing', async () => {
		const store = createDirectoryFileStore({ dir });
		await assert.rejects(store.read('secret.txt'), RangeError);
		await assert.rejects(store.read(`files/../secret.txt`), RangeError);
	});

	test('throws for a name with something before files/, also when the path it names has bytes', async () => {
		await assert.rejects(createDirectoryFileStore({ dir }).read(`copy/${OBJECT}`), RangeError);
	});

	test('throws for a name whose ending is not one ending, also when the path it names has bytes', async () => {
		const store = createDirectoryFileStore({ dir });
		for (const object of NOT_OBJECTS) {
			// oxlint-disable-next-line no-await-in-loop -- one name at a time, so a failure names its name
			await assert.rejects(store.read(object), RangeError, object);
		}
	});
});

describe('the store that ARCHIVE_BUCKET names', () => {
	test('is none for an empty value', () => {
		assert.equal(fileStoreFor(''), undefined);
	});

	test('is a directory, relative to the directory the app is started in, for any value but gs://', async () => {
		assert.deepEqual(await fileStoreFor(dir)?.read(OBJECT), BYTES);
		assert.deepEqual(await fileStoreFor(relative(process.cwd(), dir))?.read(OBJECT), BYTES);
	});

	test('is the bucket for gs://<bucket>', async () => {
		const urls: string[] = [];
		const fetch = (async (url: string | URL) => {
			urls.push(String(url));
			return String(url).includes('metadata')
				? Response.json({ access_token: 'token', expires_in: 3600 })
				: new Response(BYTES);
		}) as typeof globalThis.fetch;

		assert.deepEqual(await fileStoreFor('gs://navno-cms-archive-ingestion-dev', { fetch })?.read(OBJECT), BYTES);
		assert.equal(
			urls[1],
			`https://storage.googleapis.com/storage/v1/b/navno-cms-archive-ingestion-dev/o/files%2F${SHA}.pdf?alt=media`
		);
	});

	test('throws for gs:// with something that is not the name of a bucket', () => {
		for (const value of ['gs://', 'gs://b', 'gs://Bucket', 'gs://bucket/files', 'gs://-bucket']) {
			assert.throws(() => fileStoreFor(value), RangeError, value);
		}
	});
});
