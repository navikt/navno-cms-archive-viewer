import { error } from '@sveltejs/kit';
import { entriesOf } from '@navikt/navno-archive-client';
import type { LayoutServerLoad } from './$types';

// Loads what every entry of a page is shown with: the page, and its history. It reads nothing of the URL but the key,
// so the browser doesn't fetch it again when another entry of the same page is opened.
export const load: LayoutServerLoad = async ({ params, locals }) => {
	const [page, versions] = await Promise.all([locals.archive.page(params.key), locals.archive.versions(params.key)]);
	if (!page) error(404, 'The archive has no page with this key.');

	// A page that is removed or redirects now has no title in its document, so it gets the title it had last
	const title = page.title ?? (await locals.archive.title(params.key));
	// The line under the title has the type and the language of the newest version. A removal and a redirect have
	// neither, so it is the newest entry that is a page.
	const newest = versions.findLast((version) => version.status === 'page');
	return {
		page: {
			...page,
			...(title === undefined ? {} : { title }),
			...(newest?.type === undefined ? {} : { type: newest.type }),
			...(newest?.lang === undefined ? {} : { lang: newest.lang }),
		},
		entries: entriesOf(versions),
		// Whether the viewer can export a version as a PDF. Without the PDF app, the button says why it can't.
		canExport: locals.pdf !== undefined,
	};
};
