// node:test's test() returns a promise the runner tracks itself
/* oxlint-disable typescript/no-floating-promises */
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

// `src/env.ts` imports `building` from `$app/env`, which only SvelteKit resolves. Here it is a module that says that
// the app runs, so the schemas check the variables as they do in the pod.
registerHooks({
	resolve: (specifier, context, nextResolve) =>
		specifier === '$app/env'
			? { url: 'data:text/javascript,export const building = false;', shortCircuit: true }
			: nextResolve(specifier, context),
});

const { variables } = await import('../src/env.ts');

// Checks a value with the schema of a variable, as SvelteKit does when the app starts.
const checked = async (name: keyof typeof variables, value: string | undefined): Promise<unknown> => {
	const result = await variables[name].schema['~standard'].validate(value);
	assert.ok(!('issues' in result && result.issues !== undefined), `${name} rejected ${value}`);
	return result.value;
};

test('reads ARCHIVE_INDEX_PREFIX as an empty prefix when it is not set, and as it is when it is', async () => {
	assert.equal(await checked('ARCHIVE_INDEX_PREFIX', undefined), '');
	assert.equal(await checked('ARCHIVE_INDEX_PREFIX', 'viewer-test-'), 'viewer-test-');
});

test('reads ARCHIVE_SITE_ORIGIN as empty when it is not set, and as it is when it is', async () => {
	assert.equal(await checked('ARCHIVE_SITE_ORIGIN', undefined), '');
	assert.equal(
		await checked('ARCHIVE_SITE_ORIGIN', 'https://www.ekstern.dev.nav.no'),
		'https://www.ekstern.dev.nav.no'
	);
});

test('reads ARCHIVE_BUCKET as no store when it is not set, and as it is when it is', async () => {
	assert.equal(await checked('ARCHIVE_BUCKET', undefined), '');
	assert.equal(
		await checked('ARCHIVE_BUCKET', 'gs://navno-cms-archive-ingestion-dev'),
		'gs://navno-cms-archive-ingestion-dev'
	);
	assert.equal(await checked('ARCHIVE_BUCKET', '.local/bucket'), '.local/bucket');
});

// Whether the schema of a variable rejects a value, with issues or with an error, as SvelteKit sees it when the app
// starts.
const rejects = async (name: keyof typeof variables, value: string | undefined): Promise<boolean> => {
	try {
		const result = await variables[name].schema['~standard'].validate(value);
		return 'issues' in result && result.issues !== undefined;
	} catch {
		return true;
	}
};

test('reads PDF_GENERATOR_URL as no PDF app when it is not set or empty, and as it is when it is a URL', async () => {
	assert.equal(await checked('PDF_GENERATOR_URL', undefined), '');
	assert.equal(await checked('PDF_GENERATOR_URL', ''), '');
	assert.equal(
		await checked('PDF_GENERATOR_URL', 'http://navno-cms-archive-pdf-generator'),
		'http://navno-cms-archive-pdf-generator'
	);
});

test('rejects a PDF_GENERATOR_URL that is not a URL', async () => {
	assert.equal(await rejects('PDF_GENERATOR_URL', 'navno-cms-archive-pdf-generator'), true);
	assert.equal(await rejects('PDF_GENERATOR_URL', 'http://navno-cms-archive-pdf-generator'), false);
});
