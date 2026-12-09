<!--
	The history of a page: a field that opens the page as it was on a date, and the list of its entries by year.

	Every choice here is a link or a form that is sent with GET, so the component knows nothing about how the app
	navigates. The two check boxes and the years that are open are kept in the component.

	The links to the entries, Today and the form have `data-sveltekit-reset="false"`, and so do Older, Newer and the tabs
	of the side panel. They change what the page view shows, and stay where they are, so SvelteKit leaves the focus on
	them and the window where it is scrolled to. Without it, SvelteKit puts the focus on `<body>` and scrolls to the top
	after each of them, and a user with a keyboard has to go through every link of the screen again for each step.
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import { dateTime, yearOf } from '../format.ts';
	import type { Entry } from '@navikt/navno-archive-client';
	import { isYearOpen, yearChoicesAfterShown, yearChoicesAfterToggle, yearsOf, type YearChoices } from '../history.ts';
	import { countOf, historyLabel, historyNote, shownLabel, yearCount } from '../wording.ts';
	import DateField from './DateField.svelte';
	import Icon from './Icon.svelte';

	type Props = {
		/** The history of the page, the newest first */
		entries: Entry[];
		/** The number of the entry that is shown */
		shown?: number;
		/**
		 * The date in the field, as yyyy-mm-dd, when the entry was found by a date, or what was typed in the field and is
		 * not a date
		 */
		on?: string | undefined;
		/** True when `on` is not a date */
		invalid?: boolean;
		/** The id of the message that says why `on` is not a date */
		describedBy?: string | undefined;
		/** The URL that the form with the date is sent to */
		action: string;
		/** The parameters of the URL that the form keeps, such as the open tab and the search */
		keep?: Record<string, string>;
		/** Returns the URL that shows an entry */
		hrefOf: (entry: Entry) => string;
		/** The URL of the button Today, which shows the newest entry */
		todayHref: string;
	};
	let { entries, shown, on, invalid = false, describedBy, action, keep = {}, hrefOf, todayHref }: Props = $props();

	let pageChanges = $state(true);
	let sharedChanges = $state(true);
	const sharedCount = $derived(entries.filter((entry) => entry.change === 'shared').length);
	const years = $derived(
		yearsOf(entries.filter((entry) => (entry.change === 'shared' ? sharedChanges : pageChanges)))
	);
	const oldestYear = $derived(years.at(-1)?.year);

	// The years that the user opened or closed. `isYearOpen()` decides the rest.
	let choices: YearChoices = $state({});
	const shownEntry = $derived(entries.find((entry) => entry.number === shown));
	const shownYear = $derived(shownEntry ? yearOf(shownEntry.capturedAt) : undefined);
	const yearState = $derived({ choices, shownYear, newestYear: years[0]?.year });

	// When another entry is shown, its year is opened, also when the user closed it. `$effect.pre` runs before the
	// years are drawn with the new entry.
	$effect.pre(() => {
		const year = shownYear;
		void shown;
		choices = yearChoicesAfterShown(untrack(() => choices), year);
	});

	// The `toggle` event comes both for a click and for a change that this component makes to `open`. Only a change
	// that differs from what `isYearOpen()` gives is the user's.
	const recordToggle = (year: number, event: Event & { currentTarget: HTMLDetailsElement }) => {
		choices = yearChoicesAfterToggle(year, event.currentTarget.open, yearState);
	};

	// Scrolls the list to the entry that is shown, when it is another one than before. Only the list is scrolled:
	// `scrollIntoView()` would scroll the window too when the list is outside it, and Older and Newer keep the window
	// where it is.
	let list: HTMLElement | undefined = $state();
	$effect(() => {
		void shown;
		const entry = list?.querySelector('[aria-current="true"]');
		if (!list || !entry) return;
		const box = list.getBoundingClientRect();
		const { top, bottom } = entry.getBoundingClientRect();
		if (top < box.top) list.scrollTop -= box.top - top;
		else if (bottom > box.bottom) list.scrollTop += bottom - box.bottom;
	});
</script>

<section class="panel" aria-label="History">
	<div class="history-head">
		<div class="history-heading">
			<h2>History</h2>
			<span class="muted">{countOf(entries.length, entries)}</span>
		</div>
		<form method="get" {action} data-sveltekit-reset="false">
			<DateField id="on" name="on" label="Show the page as it was on" value={on} {invalid} {describedBy} required>
				{#each Object.entries(keep) as [name, value] (name)}
					<input type="hidden" {name} {value} />
				{/each}
				<button class="button" type="submit">Show</button>
				<a class="button" href={todayHref} data-sveltekit-reset="false">Today</a>
			</DateField>
		</form>
		<div>
			<label class="check">
				<input type="checkbox" bind:checked={pageChanges} />
				Changes to the page itself ({entries.length - sharedCount})
			</label>
			<label class="check">
				<input type="checkbox" bind:checked={sharedChanges} />
				Changes to shared content ({sharedCount})
			</label>
		</div>
	</div>

	<div class="history-list" bind:this={list}>
		{#each years as { year, entries: inYear } (year)}
			<details class="year" open={isYearOpen(year, yearState)} ontoggle={(event) => recordToggle(year, event)}>
				<summary>
					<span class="year-name"><Icon name="newer" size={16} />{year}</span>
					<span class="year-count">{yearCount(inYear, entries, year === oldestYear)}</span>
				</summary>
				{#each inYear as entry (entry.number)}
					{@const isShown = entry.number === shown}
					<a class="entry" href={hrefOf(entry)} data-sveltekit-reset="false" aria-current={isShown ? 'true' : undefined}>
						<span class="entry-top">
							<span class="entry-time">{dateTime(entry.capturedAt)}</span>
							<span class="entry-note">{isShown ? 'shown now' : historyNote(entry)}</span>
						</span>
						<span
							class="entry-change"
							class:entry-change-removed={entry.change === 'removed'}
							class:entry-change-redirected={entry.change === 'redirected'}
						>
							{#if entry.change === 'removed'}
								<Icon name="removed" size={14} stroke={2.2} />
							{:else if entry.change === 'redirected'}
								<Icon name="arrow" size={14} stroke={2.2} />
							{/if}
							{isShown ? shownLabel(entry) : historyLabel(entry)}
						</span>
					</a>
				{/each}
			</details>
		{/each}
	</div>
	<p class="history-foot">Each entry is the time the page changed. All times are Norwegian time.</p>
</section>
