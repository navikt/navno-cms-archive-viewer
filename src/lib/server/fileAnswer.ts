// Makes the answer of `/file/<id>/<name>`: the bytes of a file that a page links to, under the name of the file, or a
// sentence that says why there are none. A file from the archive can be anything the site served, also an HTML page or
// an SVG with a script in it, so the headers keep it from ever running as a page of the viewer: only a PDF is sent
// inline, as `application/pdf`; everything else is sent as `application/octet-stream`, to save; the browser takes the
// content type as it is sent; and every answer has the content security policy `sandbox`. Each of the three is enough
// on its own for an HTML or an SVG file.
import { createHash } from 'node:crypto';
import { canPreview, FILE_TEXT } from '../files.ts';
import type { Archive } from '@navikt/navno-archive-client';
import { type FileStore, objectNameOf } from '@navikt/navno-archive-client/files';

// The headers of every answer, with bytes or with a sentence. If a file were ever shown as a document, it would run no
// script and load nothing, in an origin of its own. Chromium still shows a PDF with this policy, in a frame (tried in
// the browser pane on 2026-12-08). `nosniff` makes the browser take the content type as it is sent.
const SAFE_HEADERS = {
	'content-security-policy': "sandbox; default-src 'none'",
	'x-content-type-options': 'nosniff',
};

// Answers with one sentence as plain text. `error()` of SvelteKit would answer with a page or with JSON, by the
// `accept` header of the request. In the preview frame, the browser shows the sentence. It is not kept in a cache,
// because the archive can get the file later.
//
// `sentence(404, FILE_TEXT.noBytes)` → a `Response` with status 404, `text/plain; charset=utf-8` and the sentence
const sentence = (status: number, text: string) =>
	new Response(text, {
		status,
		headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', ...SAFE_HEADERS },
	});

// Writes a name with the characters that `filename="…"` can have: printable ASCII without `"`, `\` and `%`. The
// Norwegian letters are written as the ASCII letters closest to them, and any other character as `_`.
//
// `asciiName('Søknad om støtte – året 2019.pdf')` → `'Soknad om stotte _ aret 2019.pdf'`
const NORWEGIAN_LETTERS: Record<string, string> = { æ: 'ae', ø: 'o', å: 'a', Æ: 'Ae', Ø: 'O', Å: 'A' };
const asciiName = (name: string) =>
	// With the flag `u`, a character outside the Basic Multilingual Plane is one match, and one `_`
	name.normalize('NFC').replaceAll(/[^\x20-\x7e]|["\\%]/gu, (character) => NORWEGIAN_LETTERS[character] ?? '_');

/**
 * Writes the `content-disposition` header of a file: `inline` or `attachment`, and the name of the file. A name of
 * printable ASCII without `"`, `\` and `%` is written as `filename="…"`. Any other name is written twice, as RFC 6266
 * has it: with the characters that `filename` can have, for a browser that reads only that, and as it is, in UTF-8 and
 * percent-encoded, in `filename*`.
 *
 * @example
 * `contentDispositionOf('attachment', '201908-arbs050-mottakere-av-dagpenger-tiltakspenger-ventelonn.en-maaned.pdf')`
 * → `'attachment; filename="201908-arbs050-mottakere-av-dagpenger-tiltakspenger-ventelonn.en-maaned.pdf"'`
 *
 * `contentDispositionOf('attachment', 'Søknad om støtte – året 2019.pdf')`
 * → `'attachment; filename="Soknad om stotte _ aret 2019.pdf"; filename*=UTF-8\'\'S%C3%B8knad%20om%20st%C3%B8tte%20%E2%80%93%20%C3%A5ret%202019.pdf'`
 *
 * `contentDispositionOf('inline', 'a "quoted" name;100%.pdf')`
 * → `'inline; filename="a _quoted_ name;100_.pdf"; filename*=UTF-8\'\'a%20%22quoted%22%20name%3B100%25.pdf'`
 */
export const contentDispositionOf = (kind: 'inline' | 'attachment', name: string): string => {
	const ascii = asciiName(name);
	if (ascii === name) return `${kind}; filename="${name}"`;
	// `encodeURIComponent()` leaves `'`, `(`, `)` and `*` as they are, and RFC 8187 allows none of them in `filename*`
	const encoded = encodeURIComponent(name).replace(
		/['()*]/g,
		(character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`
	);
	return `${kind}; filename="${ascii}"; filename*=UTF-8''${encoded}`;
};

/**
 * Makes the answer of `/file/<id>/<name>` for the file with an id: `<content id>:<fingerprint>` for an attachment in
 * the CMS, and the URL for any other file. It reads the record of the file from the archive, and the bytes from the
 * store, and checks that the bytes have the SHA-256 of the record. A PDF that `canPreview()` allows is sent inline as
 * `application/pdf`, unless `download` is true. Every other file is sent as `application/octet-stream`, as
 * `attachment`. When there are no bytes to send, the answer is one sentence of `FILE_TEXT`, as plain text:
 *
 * | Status | When                                                                     |
 * | ------ | ------------------------------------------------------------------------ |
 * | 503    | The viewer has no store (`files` is undefined). Nothing is read          |
 * | 404    | The archive has no record with the id. The store is not read             |
 * | 404    | The store has no bytes under the object, or the record names no object   |
 * | 500    | The bytes have another SHA-256 than the record                           |
 * | 502    | The store could not be read                                              |
 *
 * The reason of a 500, a 502, and of a record that names no object, is written to stderr. An error of the archive
 * itself is thrown, for SvelteKit to answer 500.
 *
 * @example
 * ```ts
 * const response = await fileAnswer(archive, files, 'dd43500e-b26c-4b88-bdaf-1038b63c7ef4:17abb5180c9ca9ecc0b5b2dbb5908b8ed115ae7d', { download: false });
 * response.status; // 200
 * response.headers.get('content-type'); // 'application/pdf'
 * response.headers.get('content-disposition'); // 'inline; filename="201908-arbs050-mottakere-av-dagpenger-tiltakspenger-ventelonn.en-maaned.pdf"'
 * ```
 */
export const fileAnswer = async (
	archive: Pick<Archive, 'file'>,
	files: FileStore | undefined,
	id: string,
	{ download }: { download: boolean }
): Promise<Response> => {
	if (files === undefined) return sentence(503, FILE_TEXT.notSetUp);

	const record = await archive.file(id);
	if (record === undefined) return sentence(404, FILE_TEXT.notInArchive);

	const object = objectNameOf(record);
	if (object === undefined) {
		// oxlint-disable-next-line no-console -- the app has no logger yet, and SvelteKit writes its own errors to stderr too
		console.error(`The record of the file ${id} names the object ${record.object}, which is not a file in the store`);
		return sentence(404, FILE_TEXT.noBytes);
	}

	let bytes: Uint8Array<ArrayBuffer> | undefined;
	try {
		bytes = await files.read(object);
	} catch (error) {
		// oxlint-disable-next-line no-console -- as above
		console.error(error);
		return sentence(502, FILE_TEXT.unreachable);
	}
	if (bytes === undefined) return sentence(404, FILE_TEXT.noBytes);

	// The SHA-256 proves that the bytes are the file that the record describes
	const sha256 = createHash('sha256').update(bytes).digest('hex');
	if (sha256 !== record.sha256) {
		// oxlint-disable-next-line no-console -- as above
		console.error(`The object ${object} of the file ${id} has the SHA-256 ${sha256}, and the record ${record.sha256}`);
		return sentence(500, FILE_TEXT.wrongChecksum);
	}

	const inline = !download && canPreview(record);
	return new Response(bytes, {
		headers: {
			// The content type is never the `mediaType` of the record, which is what the site sent, and can be `text/html`.
			// The name keeps the ending.
			'content-type': inline ? 'application/pdf' : 'application/octet-stream',
			'content-disposition': contentDispositionOf(inline ? 'inline' : 'attachment', record.name),
			// The bytes of an id never change, and the viewer is behind a login
			'cache-control': 'private, max-age=86400',
			...SAFE_HEADERS,
		},
	});
};
