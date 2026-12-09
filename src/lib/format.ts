// Writes times for the viewer. Every time is written in Norwegian time, whatever the time zone of the server or of the
// browser is, and with the same characters on both: the strings are put together here, and not by `Intl`, so that the
// HTML from the server and the HTML that the browser makes are the same.

import { startOfNextDay } from '@navikt/navno-archive-client';

const MONTHS = [
	'January',
	'February',
	'March',
	'April',
	'May',
	'June',
	'July',
	'August',
	'September',
	'October',
	'November',
	'December',
];

const norwegianTime = new Intl.DateTimeFormat('en-GB', {
	timeZone: 'Europe/Oslo',
	hourCycle: 'h23',
	year: 'numeric',
	month: '2-digit',
	day: '2-digit',
	hour: '2-digit',
	minute: '2-digit',
	second: '2-digit',
});

// Returns the date and the time of the clock in Norway at a time.
//
// `partsOf(Date.parse('2023-12-14T08:02:00.000Z'))` → `{ year: 2023, month: 12, day: 14, hour: 9, minute: 2, second: 0 }`
const partsOf = (time: number) => {
	const values: Record<string, number> = {};
	for (const { type, value } of norwegianTime.formatToParts(time)) values[type] = Number(value);
	return {
		year: values.year ?? 0,
		month: values.month ?? 1,
		day: values.day ?? 1,
		hour: values.hour ?? 0,
		minute: values.minute ?? 0,
		second: values.second ?? 0,
	};
};

const twoDigits = (value: number) => String(value).padStart(2, '0');

/**
 * Writes a time as a short date and the time of day, in Norwegian time.
 *
 * @example
 * `dateTime('2023-12-14T08:02:00.000Z')` → `'14 Dec 2023, 09:02'`
 */
export const dateTime = (time: string): string => {
	const { year, month, day, hour, minute } = partsOf(Date.parse(time));
	return `${day} ${MONTHS[month - 1]?.slice(0, 3)} ${year}, ${twoDigits(hour)}:${twoDigits(minute)}`;
};

/**
 * Writes a time as a full date and the time of day, in Norwegian time.
 *
 * @example
 * `longDateTime('2026-11-03T15:07:37.045Z')` → `'3 November 2026 at 16:07'`
 */
export const longDateTime = (time: string): string => {
	const { year, month, day, hour, minute } = partsOf(Date.parse(time));
	return `${day} ${MONTHS[month - 1]} ${year} at ${twoDigits(hour)}:${twoDigits(minute)}`;
};

/**
 * Writes a date from a URL, `yyyy-mm-dd`, in full. A value that is not such a date is returned as it is.
 *
 * @example
 * `longDate('2026-11-27')` → `'27 November 2026'`
 *
 * `longDate('i går')` → `'i går'`
 */
export const longDate = (date: string): string => {
	const [, year, month, day] = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date) ?? [];
	const name = MONTHS[Number(month) - 1];
	return name ? `${Number(day)} ${name} ${year}` : date;
};

/**
 * Returns the year of a time, in Norwegian time.
 *
 * @example
 * `yearOf('2023-12-31T23:30:00.000Z')` → `2024`, because the clock in Norway is 00:30 on 1 January
 */
export const yearOf = (time: string): number => partsOf(Date.parse(time)).year;

/**
 * Writes how long it is from one time to another, in whole days, or in hours when it is under two days.
 *
 * @example
 * `duration('2023-11-22T08:00:00.000Z', '2023-12-14T08:02:00.000Z')` → `'22 days'`
 *
 * `duration('2023-12-14T08:02:00.000Z', '2023-12-14T13:10:00.000Z')` → `'5 hours'`
 */
export const duration = (from: string, until: string): string => {
	const hours = Math.round((Date.parse(until) - Date.parse(from)) / 3_600_000);
	if (hours < 1) return 'under an hour';
	if (hours === 1) return '1 hour';
	if (hours < 48) return `${hours} hours`;
	return `${Math.round(hours / 24)} days`;
};

/**
 * Reads a date as a person writes it, `27.11.2026`, or as a field of the type `date` sends it, `2026-11-27`, into the
 * form that a URL of the viewer has. Undefined if the value is not a date in one of the two forms.
 *
 * @example
 * `dateOf('1.3.2020')` → `'2020-03-01'`
 *
 * `dateOf('2026-11-27')` → `'2026-11-27'`
 *
 * `dateOf('30.02.2023')` → `undefined`
 */
export const dateOf = (typed: string): string | undefined => {
	const text = typed.trim();
	const [, day, month, year] = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(text) ?? [];
	const date = year && month && day ? `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}` : text;
	// `startOfNextDay()` has no time for a day that the month doesn't have, or for another form
	return startOfNextDay(date) === undefined ? undefined : date;
};

/**
 * Writes a date from a URL, `yyyy-mm-dd`, as a person writes it in a field for a date, `dd.mm.yyyy`. Any other value,
 * also a day that the month doesn't have, is returned as it is: a field then shows what was typed.
 *
 * @example
 * `fieldDate('2026-11-27')` → `'27.11.2026'`
 *
 * `fieldDate('i dag')` → `'i dag'`
 *
 * `fieldDate('2026-02-30')` → `'2026-02-30'`
 */
export const fieldDate = (date: string): string => {
	if (startOfNextDay(date) === undefined) return date;
	const [year, month, day] = date.split('-');
	return `${day}.${month}.${year}`;
};

/**
 * Writes the date in Norway at a time, with the name of the month cut to three letters.
 *
 * @example
 * `shortDate('2025-02-03T08:00:00.000Z')` → `'3 Feb 2025'`
 *
 * `shortDate('2023-12-31T23:30:00.000Z')` → `'1 Jan 2024'`, because the clock in Norway is 00:30 on 1 January
 */
export const shortDate = (time: string): string => {
	const { year, month, day } = partsOf(Date.parse(time));
	return `${day} ${MONTHS[month - 1]?.slice(0, 3)} ${year}`;
};

/**
 * Writes the month and the year in Norway at a time, with the name of the month in full.
 *
 * @example
 * `monthAndYear('2021-05-10T11:03:55.468Z')` → `'May 2021'`
 *
 * `monthAndYear('2023-12-31T23:30:00.000Z')` → `'January 2024'`
 */
export const monthAndYear = (time: string): string => {
	const { year, month } = partsOf(Date.parse(time));
	return `${MONTHS[month - 1]} ${year}`;
};

/**
 * Writes the day and the month in Norway at a time, with the name of the month in full.
 *
 * @example
 * `dayAndMonth('2021-05-10T11:03:55.468Z')` → `'10 May'`
 *
 * `dayAndMonth('2023-12-31T23:30:00.000Z')` → `'1 January'`
 */
export const dayAndMonth = (time: string): string => {
	const { month, day } = partsOf(Date.parse(time));
	return `${day} ${MONTHS[month - 1]}`;
};

/**
 * Writes the date and the time of day in Norway at a time, for the name of a file: `yyyy-mm-dd_hhmm`.
 *
 * @example
 * `fileTime('2026-11-03T15:07:37.045Z')` → `'2026-11-03_1607'`
 *
 * `fileTime('2026-06-30T22:30:00.000Z')` → `'2026-07-01_0030'`, because Norway is two hours ahead of UTC in summer
 */
export const fileTime = (time: string): string => {
	const { year, month, day, hour, minute } = partsOf(Date.parse(time));
	return `${year}-${twoDigits(month)}-${twoDigits(day)}_${twoDigits(hour)}${twoDigits(minute)}`;
};

/**
 * Writes the size of a file, in units of 1000: bytes, kB, MB and GB. A size in kB is rounded to a whole number, and a
 * size in MB or GB has one decimal.
 *
 * @example
 * `sizeOf(1)` → `'1 byte'`
 *
 * `sizeOf(48213)` → `'48 kB'`
 *
 * `sizeOf(999500)` → `'1.0 MB'`, because 999.5 kB is rounded to 1000 kB
 *
 * `sizeOf(1289748)` → `'1.3 MB'`
 */
export const sizeOf = (bytes: number): string => {
	if (bytes === 1) return '1 byte';
	if (bytes < 1000) return `${bytes} bytes`;
	if (Math.round(bytes / 1000) < 1000) return `${Math.round(bytes / 1000)} kB`;
	if (Number((bytes / 1_000_000).toFixed(1)) < 1000) return `${(bytes / 1_000_000).toFixed(1)} MB`;
	return `${(bytes / 1_000_000_000).toFixed(1)} GB`;
};

/**
 * Returns the date in Norway at a time, as `yyyy-mm-dd`.
 *
 * @example
 * `dateInNorway(Date.parse('2026-12-05T23:30:00.000Z'))` → `'2026-12-06'`
 */
export const dateInNorway = (time: number): string => {
	const { year, month, day } = partsOf(time);
	return `${year}-${twoDigits(month)}-${twoDigits(day)}`;
};
