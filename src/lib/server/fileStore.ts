// Where the viewer reads the bytes of a file that a page links to. The ingester stores them in a bucket in Google Cloud
// Storage, each one as the object `files/<sha256><ending>`, and the record of the file in OpenSearch names the object.
// On the developer's machine, `pnpm seed` stores them in a directory in place of the bucket. `FileStore` reads one
// object, from either. The file imports nothing from SvelteKit.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createBucketFileStore, type FileStore, OBJECT_NAME } from '@navikt/navno-archive-client/files';

/**
 * Makes a `FileStore` that reads the objects from a directory, as `pnpm seed` writes them: the object
 * `files/faaa005a….pdf` is the file `<dir>/files/faaa005a….pdf`. `read()` throws a `RangeError` for a name that is not
 * in the form of `OBJECT_NAME`.
 *
 * @example
 * ```ts
 * const store = createDirectoryFileStore({ dir: '/Users/x/navno-cms-archive-viewer/.local/bucket' });
 * await store.read('files/faaa005a2ca53360e989d6b9be54758f4dd13af3200060de95b2f7df339d91bb.pdf'); // Uint8Array(676)
 * await store.read(`files/${'0'.repeat(64)}.pdf`); // undefined
 * ```
 */
export const createDirectoryFileStore = ({ dir }: { dir: string }): FileStore => ({
	read: async (object) => {
		if (!OBJECT_NAME.test(object)) throw new RangeError(`Not the name of an object with a file: ${object}`);
		try {
			return new Uint8Array(await readFile(join(dir, object)));
		} catch (error) {
			if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return undefined;
			throw error;
		}
	},
});

// The name of a bucket in Cloud Storage: 3 to 63 lower-case letters, digits, `-`, `_` and `.`, starting and ending with
// a letter or a digit (https://cloud.google.com/storage/docs/buckets#naming). A name with a dot can be longer, and the
// archive's buckets have none.
const BUCKET_NAME = /^[a-z0-9][a-z0-9._-]{1,61}[a-z0-9]$/;

/**
 * Makes the `FileStore` that the value of `ARCHIVE_BUCKET` names. `gs://<bucket>` is a bucket in Cloud Storage. Any
 * other value is a directory, relative to the directory that the app is started in. An empty value is no store, and the
 * viewer then opens no file. Throws a `RangeError` for `gs://` with something that is not the name of a bucket.
 *
 * @example
 * `fileStoreFor('gs://navno-cms-archive-ingestion-dev')` → `createBucketFileStore({ bucket: 'navno-cms-archive-ingestion-dev' })`
 *
 * `fileStoreFor('.local/bucket')` → `createDirectoryFileStore({ dir: '<the directory the app is started in>/.local/bucket' })`
 *
 * `fileStoreFor('')` → `undefined`
 */
export const fileStoreFor = (
	value: string,
	{ fetch = globalThis.fetch }: { fetch?: typeof globalThis.fetch } = {}
): FileStore | undefined => {
	if (value === '') return undefined;
	if (!value.startsWith('gs://')) return createDirectoryFileStore({ dir: value });
	const bucket = value.slice('gs://'.length);
	if (!BUCKET_NAME.test(bucket)) throw new RangeError(`Not the name of a bucket in ARCHIVE_BUCKET: ${value}`);
	return createBucketFileStore({ bucket, fetch });
};
