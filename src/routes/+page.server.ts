import type { PageServerLoad } from './$types';

// Loads what the start page shows under its two forms: what the archive covers. The top bar reads it too, for the
// month that the archive starts in.
export const load: PageServerLoad = async ({ locals }) => ({ coverage: await locals.archive.coverage() });
