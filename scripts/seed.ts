// Fills the OpenSearch on this machine with an archive to build the viewer against.
//
// Everything is stored through the ingester's own sink, `createOpenSearchSink()`, so the indices and the documents are
// the ones that the real archive has. The script imports the ingester from the folder next to this repository,
// `../navno-cms-archive-ingestion`, and reads three of its fixture pages. The fixture page of the table is also stored
// as two more pages, one that redirects now and one that is removed now. It is a tool for development: the app
// doesn't use it, and `pnpm lint` and `pnpm test` run without that folder.
//
// The script deletes the four indices of the archive before it fills them. It therefore refuses to run against an
// OpenSearch that is not on this machine.
//
//   pnpm seed               five sample pages with a history, and 200 pages as www.nav.no serves them now
//   pnpm seed --pages 0     the five sample pages only, without a request to www.nav.no
//   pnpm seed --pages 500   the five sample pages, and 500 pages from www.nav.no
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { parseArgs } from 'node:util';
import {
	createIngester,
	createOpenSearchSink,
	createSiteSource,
	fetchSitemapTargets,
	messageOf,
	targetName,
	type Bucket,
	type Logger,
	type PageSnapshot,
	type Sink,
	type Target,
} from '../../navno-cms-archive-ingestion/src/ingest.ts';
import { parsePage } from '../../navno-cms-archive-ingestion/src/parser.ts';
import { aapHistory, type AapState } from '../test/sampleArchive.ts';

const FIXTURES = new URL('../../navno-cms-archive-ingestion/test/fixtures/pages/', import.meta.url);
const SITE = 'https://www.nav.no';
const INDICES = ['ingestion-pages-v1', 'ingestion-snapshots-v1', 'ingestion-files-v1', 'ingestion-state-v1'];
// Where the bytes of files, and of pages as they were served, are stored. On Nais they are in a bucket.
const BUCKET_DIR = new URL('../.local/bucket/', import.meta.url).pathname;

// The last time the nightly full sweep checked the sample pages, in the sample archive
const LAST_CHECK = '2026-12-05T01:11:00.000Z';

const print = (line: string) => process.stderr.write(`${line}\n`);

const logger: Logger = {
	info: () => {},
	warn: (message, ...details) => print(`warning: ${message} ${details.map((detail) => messageOf(detail)).join(' ')}`),
	error: (message, ...details) => print(`error: ${message} ${details.map((detail) => messageOf(detail)).join(' ')}`),
};

const sha256 = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex');

const MEDIA_TYPES: Record<string, string> = {
	pdf: 'application/pdf',
	xls: 'application/vnd.ms-excel',
	xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

// Makes a bucket that stores each object as a file in a directory, with a `.json` file next to it for the media type
// and the description of the object. As the sink expects of a bucket, an object that is already there is left as it is.
//
// `directoryBucket('.local/bucket').put('files/1d39….pdf', bytes, 'application/pdf', { id: 'dd43500e-…' })` writes
// `.local/bucket/files/1d39….pdf` and `.local/bucket/files/1d39….pdf.json`
const directoryBucket = (dir: string): Bucket => ({
	put: async (name, bytes, contentType, customMetadata) => {
		const path = join(dir, name);
		await mkdir(dirname(path), { recursive: true });
		try {
			// `wx` fails when the file exists
			await writeFile(path, bytes, { flag: 'wx' });
		} catch (error) {
			if (error instanceof Error && 'code' in error && error.code === 'EEXIST') return;
			throw error;
		}
		await writeFile(`${path}.json`, JSON.stringify({ contentType, customMetadata }, null, '\t'));
	},
});

// Makes a PDF of one A4 page with one line of text in Helvetica, which a PDF viewer shows. The line has to be ASCII. The
// table at the end of a PDF has the offset of each object in bytes, so the offsets are counted from the bytes as they
// are written.
//
// `minimalPdf('Sample bytes in place of tall.pdf')` → the bytes of a PDF that starts with `%PDF-1.4` and ends with
// `%%EOF`, which `file` calls "PDF document, version 1.4, 1 pages"
const minimalPdf = (line: string): Uint8Array => {
	// `\`, `(` and `)` are escaped in a string of PDF
	const text = line.replaceAll(/[\\()]/g, (character) => `\\${character}`);
	const content = `BT /F1 12 Tf 72 770 Td (${text}) Tj ET`;
	const objects = [
		'<< /Type /Catalog /Pages 2 0 R >>',
		'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
		'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
		`<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
		'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
	];
	let pdf = '%PDF-1.4\n';
	const offsets = objects.map((object, index) => {
		const offset = pdf.length;
		pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
		return offset;
	});
	const xref = pdf.length;
	// Each line of the table is 20 bytes: ten digits, a space, five digits, a space, `n` or `f`, a space and `\n`
	pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
	pdf += offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('');
	pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
	return new TextEncoder().encode(pdf);
};

// Makes an id in the form of a version id in XP, from a name.
//
// `versionId('table-1')` → `'5a0c6e0a-7d0f-4f2c-9b61-3c1e5f0e8a11'` (the digits depend on the name)
const versionId = (name: string) => {
	const hex = sha256(name);
	return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
};

const readFixture = (name: string) => readFile(new URL(name, FIXTURES), 'utf8');

// Makes a `page` snapshot from the HTML of a page as the frontend served it
const pageSnapshot = (
	html: string,
	fields: Pick<PageSnapshot, 'number' | 'capturedAt' | 'cause' | 'url' | 'version'>
): PageSnapshot => {
	const parsed = parsePage(html, { url: fields.url });
	return { key: `${parsed.meta.contentId}:${parsed.meta.layer}`, status: 'page', ...fields, ...parsed };
};

// Writes the fixture page of /aap as it would have been with other values. The fixture has the values of the last
// state of the sample history, so the newest snapshot is the fixture itself, unchanged.
//
// The first occurrence of each string is in the rendered content. The later ones are in the page data of Next.js,
// which the parser doesn't read content from.
const aapHtml = (fixture: string, { updated, name, amount, answerDays, hours }: AapState) =>
	fixture
		.replace('<!-- -->03.11.2026', `<!-- -->${updated}`)
		.replaceAll('hjelp fra Nav på grunn', `hjelp fra ${name} på grunn`)
		.replace('540 734', amount.replace(' ', ' '))
		.replace('<!-- -->3<!-- --> arbeidsdager', `<!-- -->${answerDays}<!-- --> arbeidsdager`)
		.replace('Åpent hverdager kl. 9–15.', `Åpent hverdager kl. ${hours}.`);

// /aap with the 39 snapshots of the sample history, from May 2021 to November 2026. The newest one is the fixture page
// as nav.no served it.
const storeAap = async (sink: Sink) => {
	const fixture = await readFixture('aap.html');
	const url = `${SITE}/aap`;
	let key = '';

	for (const { number, at, state, version } of aapHistory()) {
		const snapshot = pageSnapshot(aapHtml(fixture, state), { number, capturedAt: at, cause: 'replay', url, version });
		key = snapshot.key;
		// oxlint-disable-next-line no-await-in-loop -- the snapshots of a page are stored in order
		await sink.putSnapshot(snapshot);
	}
	await sink.confirmUnchanged(key, LAST_CHECK, url);
	return url;
};

// An article from 2019 with one version, which links to six files. The archive has five of them.
const storeArticle = async (sink: Sink) => {
	const url = `${SITE}/no/nav-og-samfunn/statistikk/arbeidssokere-og-stillinger-statistikk/relatert-informasjon/stonader-til-arbeidssokere45`;
	const capturedAt = '2019-12-01T19:46:03.057Z';
	const snapshot = pageSnapshot(await readFixture('statistikk-arkiv.html'), {
		number: 1,
		capturedAt,
		cause: 'replay',
		url,
		version: { id: versionId('article-1'), time: capturedAt },
	});
	await sink.putSnapshot(snapshot);
	await sink.confirmUnchanged(snapshot.key, LAST_CHECK, url);

	await Promise.all(
		snapshot.files.slice(0, -1).map((file) => {
			// The bytes are a placeholder, and not the file. A PDF is a PDF of one page, so that a PDF viewer can show it.
			const line = `Sample bytes in place of ${file.name}`;
			const bytes = file.name.toLowerCase().endsWith('.pdf') ? minimalPdf(line) : new TextEncoder().encode(line);
			return sink.putFile(
				{
					id: file.id ?? file.url,
					sha256: sha256(bytes),
					name: file.name,
					mediaType: MEDIA_TYPES[file.name.split('.').at(-1) ?? ''] ?? 'application/octet-stream',
					size: bytes.length,
					url: file.url,
					storedAt: capturedAt,
				},
				bytes
			);
		})
	);
	return url;
};

// The content id and the title of the fixture page of the table, which `copyOf()` replaces
const TABLE_ID = 'b9d9573f-5ca4-46e0-aad6-d1e0b3d17a0a';
const TABLE_TITLE =
	'Tabell 8. Personer med avgang fra status nedsatt arbeidsevne som 6 måneder senere var registrert som arbeidstaker. 201901 til 202003. Antall og prosent';
// A paragraph with a link to /aap, so that /aap has pages that link to it in the local archive
const LINK_TO_AAP = '<p>Se også <a href="/aap">Arbeidsavklaringspenger (AAP)</a>.</p>';

// Writes the fixture page of the table as another page, with another content id and title, and a paragraph after the
// heading of the content. The heading is the title and a full stop, and it is the only place in the page where `</h2>`
// follows them. A paragraph after the first `</h1>` or `</h2>` of the page is not in the content.
//
// `copyOf(fixture, '7b9d2c41-…', 'Et eksempel på en side som er flyttet', LINK_TO_AAP)` → a page that `parsePage()`
// reads with `meta.contentId: '7b9d2c41-…'`, the title "Et eksempel på en side som er flyttet - nav.no", and
// `links: [{ href: 'https://www.nav.no/aap', text: 'Arbeidsavklaringspenger (AAP)', kind: 'page' }]`
const copyOf = (fixture: string, id: string, title: string, paragraph: string) =>
	fixture
		.replaceAll(TABLE_ID, id)
		.replaceAll(TABLE_TITLE, title)
		.replace(`${title}.</h2>`, `${title}.</h2>${paragraph}`);

// A statistics table with two versions from XP's history. After that, the app found that it was removed from the
// site, and a day later that it was there again. Those two snapshots have no version in XP, because the app fetches
// from the site. The page that is back links to /aap.
const storeTable = async (sink: Sink) => {
	const fixture = await readFixture('statistikk-tabell.html');
	const url = `${SITE}/no/nav-og-samfunn/statistikk/arbeidssokere-og-stillinger-statistikk/ekstra-stor-tabell/tabell-8.personer-med-avgang-fra-status-nedsatt-arbeidsevne-som-6-maneder-senere-var-registrert-som-arbeidstaker.201901-til-202003.antall-og-prosent`;
	const first = pageSnapshot(fixture.replaceAll('201901 til 202003', '201901 til 201912'), {
		number: 1,
		capturedAt: '2020-08-14T12:19:09.859Z',
		cause: 'replay',
		url,
		version: { id: versionId('table-1'), time: '2020-08-14T12:19:09.859Z' },
	});
	const second = pageSnapshot(fixture, {
		number: 2,
		capturedAt: '2021-06-03T14:01:31.995Z',
		cause: 'replay',
		url,
		version: { id: versionId('table-2'), time: '2021-06-03T14:01:31.995Z' },
	});
	// The page is back with other content than it had: a snapshot is only stored when the content hash has changed
	const back = pageSnapshot(
		fixture
			.replaceAll('Antall og prosent', 'Antall og prosent (rettet)')
			.replace('Antall og prosent (rettet).</h2>', `Antall og prosent (rettet).</h2>${LINK_TO_AAP}`),
		{ number: 4, capturedAt: '2026-12-05T07:30:00.000Z', cause: 'invalidation', url }
	);
	await sink.putSnapshot(first);
	await sink.putSnapshot(second);
	await sink.putSnapshot({
		key: first.key,
		number: 3,
		status: 'gone',
		capturedAt: '2026-12-04T09:15:00.000Z',
		cause: 'invalidation',
		url,
	});
	await sink.putSnapshot(back);
	return url;
};

// A page that redirects now: a version from XP's history that links to /aap, and then a redirect to /aap that the
// nightly full sweep found
const storeMoved = async (sink: Sink) => {
	const fixture = await readFixture('statistikk-tabell.html');
	const url = `${SITE}/no/nav-og-samfunn/statistikk/et-eksempel-som-er-flyttet`;
	const capturedAt = '2023-02-02T09:41:00.000Z';
	const version = pageSnapshot(
		copyOf(fixture, '7b9d2c41-5e6f-4a0b-8c3d-9e1f2a3b4c5d', 'Et eksempel på en side som er flyttet', LINK_TO_AAP),
		{ number: 1, capturedAt, cause: 'replay', url, version: { id: versionId('moved-1'), time: capturedAt } }
	);
	await sink.putSnapshot(version);
	await sink.putSnapshot({
		key: version.key,
		number: 2,
		status: 'redirect',
		capturedAt: '2025-02-03T08:00:00.000Z',
		cause: 'sweep',
		url,
		location: `${SITE}/aap`,
	});
	return { url, key: version.key };
};

// A page that is removed now: two versions from XP's history that link to /aap, and the removal, which XP's history
// has as the time the page was unpublished
const storeRemoved = async (sink: Sink) => {
	const fixture = await readFixture('statistikk-tabell.html');
	const url = `${SITE}/no/nav-og-samfunn/statistikk/et-eksempel-som-er-fjernet`;
	const id = '3f0a6f6e-8c1d-4a53-9b7e-2d5c1e0f4a10';
	const title = 'Et eksempel på en side som er fjernet';
	const paragraphs = [LINK_TO_AAP, `${LINK_TO_AAP}<p>Siden blir fjernet 1. september 2022.</p>`];
	const times = ['2022-03-08T09:00:00.000Z', '2022-04-01T07:00:00.000Z'];
	let key = '';
	for (const [position, paragraph] of paragraphs.entries()) {
		const capturedAt = times[position] ?? '';
		const snapshot = pageSnapshot(copyOf(fixture, id, title, paragraph), {
			number: position + 1,
			capturedAt,
			cause: 'replay',
			url,
			version: { id: versionId(`removed-${position + 1}`), time: capturedAt },
		});
		key = snapshot.key;
		// oxlint-disable-next-line no-await-in-loop -- the snapshots of a page are stored in order
		await sink.putSnapshot(snapshot);
	}
	await sink.putSnapshot({
		key,
		number: 3,
		status: 'gone',
		capturedAt: '2022-09-01T06:00:00.000Z',
		cause: 'replay',
		url,
	});
	return { url, key };
};

// Picks `count` items from a list, spread evenly over it.
//
// `pickEvenly(['a', 'b', 'c', 'd', 'e', 'f'], 3)` → `['a', 'c', 'e']`
const pickEvenly = <Item>(items: Item[], count: number): Item[] =>
	count >= items.length
		? items
		: Array.from({ length: count }, (_, index) => items[Math.floor((index * items.length) / count)]).filter(
				(item) => item !== undefined
			);

// Captures pages as www.nav.no serves them now, with the ingester, as the app does on Nais. The pages are picked
// evenly from the sitemap. The files that the pages link to are not downloaded.
const captureFromSite = async (sink: Sink, count: number, samplePaths: Set<string>) => {
	const listed = (await fetchSitemapTargets({ url: `${SITE}/sitemap.xml` })).filter(
		(target: Target) => !('path' in target) || !samplePaths.has(target.path)
	);
	const targets = pickEvenly(listed, count);
	print(`${listed.length} pages are in the sitemap. Capturing ${targets.length} of them.`);

	let done = 0;
	const ingester = createIngester({
		source: createSiteSource({ origin: SITE }),
		sink,
		logger,
		sweepDelay: 250,
		shouldStoreFile: () => false,
		onOutcome: (outcome, target) => {
			done += 1;
			if (outcome.result === 'failed' || done % 25 === 0) {
				print(`${done}/${targets.length} ${targetName(target)}: ${outcome.result}`);
			}
		},
	});
	return ingester.sweep(targets, 'manual');
};

const main = async () => {
	const { values } = parseArgs({ options: { pages: { type: 'string', default: '200' } } });
	const pages = Number(values.pages);
	if (!Number.isInteger(pages) || pages < 0) throw new Error('--pages takes a whole number, such as --pages 200');

	const url = process.env.OPEN_SEARCH_URI;
	if (!url) throw new Error('OPEN_SEARCH_URI is not set. Run the script with `pnpm seed`.');
	if (!['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname)) {
		throw new Error(
			`The script deletes the indices of the archive, so it only runs against this machine, and not ${url}`
		);
	}
	const username = process.env.OPEN_SEARCH_USERNAME ?? '';
	const password = process.env.OPEN_SEARCH_PASSWORD ?? '';
	const authorization = `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}`;

	await Promise.all(
		INDICES.map(async (index) => {
			const response = await fetch(new URL(`/${index}`, url), { method: 'DELETE', headers: { authorization } });
			if (!response.ok && response.status !== 404) {
				throw new Error(`OpenSearch answered ${response.status} for DELETE /${index}`);
			}
		})
	);

	// The sink makes the four indices with the fields that the ingester defines, and stores the stylesheet
	const sink = await createOpenSearchSink({ url, username, password, bucket: directoryBucket(BUCKET_DIR) });
	print('OpenSearch has made the four indices of the archive.');

	const [moved, removed, ...sampleUrls] = await Promise.all([
		storeMoved(sink),
		storeRemoved(sink),
		storeAap(sink),
		storeArticle(sink),
		storeTable(sink),
	]);
	print('Stored the three sample pages: /aap with 39 snapshots, an article with six files, and a table.');
	print(`Stored two more that link to /aap: ${moved.key}, which redirects, and ${removed.key}, which is removed.`);
	sampleUrls.push(moved.url, removed.url);

	if (pages > 0) {
		const samplePaths = new Set(sampleUrls.map((sampleUrl) => new URL(sampleUrl).pathname));
		const report = await captureFromSite(sink, pages, samplePaths);
		print(`Captured from ${SITE}: ${JSON.stringify(report)}`);
	}

	// A search only finds what OpenSearch has refreshed
	await fetch(new URL('/_refresh', url), { method: 'POST', headers: { authorization } });
	const counts = await Promise.all(
		INDICES.map(async (index) => {
			const response = await fetch(new URL(`/${index}/_count`, url), { headers: { authorization } });
			return `${index}: ${((await response.json()) as { count: number }).count} documents`;
		})
	);
	print(counts.join('\n'));
};

await main();
