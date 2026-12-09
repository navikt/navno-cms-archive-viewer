// The way of the filter of a period on screen 2. The heading of the filter follows it, so that the screen says what the
// search does. `hooks.server.ts` gives the same constant to `createArchive()`.
import type { PeriodFilter } from '@navikt/navno-archive-client';

/**
 * How the search reads the period of screen 2: `on-site`, the versions that were on the site at some time in the
 * period, as the filter is drawn. Set it to `changed` for the versions that started in the period.
 */
export const PERIOD_FILTER: PeriodFilter = 'on-site';

/**
 * The heading of the filter of a period, for each way of the filter.
 *
 * @example
 * `PERIOD_HEADINGS[PERIOD_FILTER]` → `'On the site between'`
 *
 * `PERIOD_HEADINGS.changed` → `'Changed between'`
 */
export const PERIOD_HEADINGS: Record<PeriodFilter, string> = {
	'on-site': 'On the site between',
	changed: 'Changed between',
};
