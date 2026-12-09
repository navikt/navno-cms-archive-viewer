import { error } from '@sveltejs/kit';
import { DOCUMENT_HEADERS, documentOf } from '#lib/server/document.ts';
import type { RequestHandler } from './$types';

// Answers with the archived page of a version as an HTML document. The frame on the page of the version shows it.
export const GET: RequestHandler = async ({ params, locals }) => {
	const document = /^[1-9]\d*$/.test(params.number)
		? await documentOf(locals.archive, params.key, Number(params.number))
		: undefined;
	if (document === undefined) error(404, 'The archive has no such version of the page.');
	return new Response(document, { headers: DOCUMENT_HEADERS });
};
