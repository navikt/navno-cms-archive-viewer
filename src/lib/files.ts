// What the viewer does with a file that a page links to: which files are previewed, and the sentences that the route
// `/file/<id>/<name>` answers with when it has no bytes to send. The route and the Files tab both read them, so this
// file makes no request and imports nothing from the server.

/**
 * The largest file that is previewed, in bytes. A larger PDF is sent as a download only. The number is not measured:
 * the largest file of a real archive is not known.
 */
export const MAX_PREVIEW_BYTES = 25_000_000;

/**
 * Tells whether a file is previewed: sent inline, as `application/pdf`, so that the browser shows it in its PDF viewer.
 * That is a file whose name ends in `.pdf`, in any case, and that has at most `MAX_PREVIEW_BYTES`. Every other file is
 * sent as a download, so that a file from the archive never runs as a page of the viewer.
 *
 * @example
 * `canPreview({ name: 'tall.PDF', size: 676 })` → `true`
 *
 * `canPreview({ name: 'side.html', size: 50 })` → `false`
 *
 * `canPreview({ name: 'tall.pdf', size: 25_000_001 })` → `false`
 */
export const canPreview = ({ name, size }: { name: string; size: number }): boolean =>
	name.toLowerCase().endsWith('.pdf') && size <= MAX_PREVIEW_BYTES;

/**
 * The sentences that `/file/<id>/<name>` answers with when it has no bytes to send, as plain text. In the preview
 * frame, the browser shows the sentence. `notSetUp` is also what the Files tab says when the viewer opens no file.
 */
export const FILE_TEXT = {
	/** 404: the archive has no record with the id */
	notInArchive: "The archive doesn't have this file. The page linked to it, and the archive has only the link.",
	/** 404: the archive has a record of the file, and the store has no bytes under its object */
	noBytes: 'The archive has a record of this file, but not its bytes.',
	/** 500: the bytes have another SHA-256 than the record */
	wrongChecksum: "The bytes in the archive don't match the checksum of this file.",
	/** 503: `ARCHIVE_BUCKET` is not set */
	notSetUp: "Files can't be opened in this copy of the viewer.",
	/** 502: the store answered with an error, or not at all */
	unreachable: 'The files of the archive could not be reached. Try again in a minute.',
};
