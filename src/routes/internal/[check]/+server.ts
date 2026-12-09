import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

// What Nais asks to find out whether the pod is alive and ready: `/internal/alive` and `/internal/ready`. They are the
// paths that `internal()` from @navikt/navno-server has, so the Nais files stay as they are if the app is later started
// inside the Hono server of the team. The app has no `/internal/metrics`.
export const GET: RequestHandler = ({ params }) => {
	if (params.check !== 'alive' && params.check !== 'ready') error(404, 'Not found');
	return new Response('OK');
};
