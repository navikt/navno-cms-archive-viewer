import { exportPdf } from '#lib/server/exportPdf.ts';
import { isPdfError } from '@navikt/navno-archive-client/pdf';
import { EXPORT_TEXT, exportFailed } from '#lib/wording.ts';
import type { RequestHandler } from './$types';

// Answers with one sentence as plain text. `error()` of SvelteKit would answer with a page or with JSON, by the
// `accept` header of the request, and the dialog shows the text of the answer as it is. Without the script of the
// dialog, the browser shows the sentence as a page.
const sentence = (status: number, text: string) =>
	new Response(text, { status, headers: { 'content-type': 'text/plain; charset=utf-8' } });

// Answers with the PDF of a version of a page, as a file to save. `?pdfa=on`, which the check box of the dialog sends,
// makes it a PDF/A. 503 when the viewer has no PDF app, 404 when the archive has no such version or it is not a page,
// 502 when the PDF app answered with an error or could not be reached, and 504 when it did not answer in time.
export const GET: RequestHandler = async ({ params, url, locals }) => {
	if (locals.pdf === undefined) return sentence(503, EXPORT_TEXT.notSetUp);
	if (!/^[1-9]\d*$/.test(params.number)) return sentence(404, EXPORT_TEXT.noPage);
	const pdfa = url.searchParams.get('pdfa') === 'on';

	let made: Awaited<ReturnType<typeof exportPdf>>;
	try {
		made = await exportPdf({ archive: locals.archive, pdf: locals.pdf }, params.key, Number(params.number), { pdfa });
	} catch (error) {
		if (!isPdfError(error)) throw error;
		// The user gets the sentence, and the log the status and the text that the PDF app answered with
		// oxlint-disable-next-line no-console -- the app has no logger yet, and SvelteKit writes its own errors to stderr too
		console.error(error);
		return sentence(error.reason === 'timeout' ? 504 : 502, exportFailed(error.reason, locals.pdf.timeout));
	}
	if (made === undefined) return sentence(404, EXPORT_TEXT.noPage);

	return new Response(made.bytes, {
		headers: {
			'content-type': 'application/pdf',
			// The name has only ASCII characters, so it needs no `filename*`
			'content-disposition': `attachment; filename="${made.name}"`,
			// A PDF is made anew for each request, and the stylesheet of the archive can change between two
			'cache-control': 'no-store',
		},
	});
};
