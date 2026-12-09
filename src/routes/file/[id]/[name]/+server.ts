import { fileAnswer } from '#lib/server/fileAnswer.ts';
import type { RequestHandler } from './$types';

// Answers with the bytes of a file that a page links to, under the name of the file: a PDF inline, and anything else,
// or anything with `?download`, as a file to save. The name in the path is for people to read, and for the name that a
// PDF viewer offers when it saves: the answer has the name from the record. `fileAnswer()` has the statuses.
export const GET: RequestHandler = ({ params, url, locals }) =>
	fileAnswer(locals.archive, locals.files, params.id, { download: url.searchParams.has('download') });
