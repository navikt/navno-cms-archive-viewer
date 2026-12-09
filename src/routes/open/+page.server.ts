import { redirect } from '@sveltejs/kit';
import { dateOf } from '#lib/format.ts';
import { pageHref } from '#lib/links.ts';
import type { PageServerLoad } from './$types';

// Loads screen 3, the answer of "Open a historical page", for the URL and the date in the query string. When the
// archive has a page for them, the answer is a 307 to the page. Every other answer is sent with status 200, with what
// was typed, so that the form shows it again.
export const load: PageServerLoad = async ({ url, locals }) => {
	const typed = { url: (url.searchParams.get('url') ?? '').trim(), on: (url.searchParams.get('on') ?? '').trim() };
	if (typed.url === '') redirect(307, '/');

	// Without a date, the page as it is now. A date that is not a date is not asked about.
	const on = dateOf(typed.on);
	if (typed.on !== '' && on === undefined) return { typed, notADate: true as const };

	const answer = await locals.archive.openByUrl(on === undefined ? { url: typed.url } : { url: typed.url, on });
	if (answer.answer === 'page') redirect(307, pageHref(answer.key, answer.on === undefined ? {} : { on: answer.on }));

	// The answer `never` names the month that the archive starts in
	if (answer.answer === 'never') return { typed, answer, coverage: await locals.archive.coverage() };
	return { typed, answer };
};
