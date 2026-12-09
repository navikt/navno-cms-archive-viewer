<!--
	The entry that is shown: the bar with its date and its period, the archived page in a frame or what was there
	instead, and the panel about the entry.
-->
<script lang="ts">
	import { navigating, page } from '$app/state';
	import type { Entry } from '@navikt/navno-archive-client';
	import { neighboursOf, pagesAround, shownDate } from '#lib/history.ts';
	import { documentHref, openedFileOf, pageHref, tabOf, withFile, withoutFile } from '#lib/links.ts';
	import { pageNameOf } from '#lib/pageName.ts';
	import { entryTabTitle, headingOf, periodOf } from '#lib/wording.ts';
	import ArchivedPage from '#lib/ui/ArchivedPage.svelte';
	import SidePanel from '#lib/ui/SidePanel.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const key = $derived(data.page.key);
	const tab = $derived(tabOf(page.url.searchParams.get('tab')));
	// The search that the page was opened from: a link to another entry of the page keeps it, and a link to another page
	// doesn't
	const search = $derived(page.url.searchParams.get('search') ?? undefined);
	// The load function found the entry in the history, so the history has it
	const entry = $derived(data.entries.find((other) => other.number === data.number)!);
	const neighbours = $derived(neighboursOf(data.entries, entry));
	const dates = $derived({ on: data.on, checkedAt: data.page.checkedAt, today: data.today });
	const date = $derived(shownDate(entry, dates));
	// The title that the page had in this version, or the title it had last for a removal or a redirect
	const name = $derived(pageNameOf(data.details?.title ?? data.page.title ?? 'A page'));
	// The URL of the screen as a `URL`, which the functions of `links.ts` take. `page.url` has a read-only type. The
	// file that is opened in the Files tab is read from it here, and no load function reads it, so opening a file loads
	// nothing.
	const url = $derived(new URL(page.url.href));
	const hrefOf = (other: Entry) => pageHref(key, { time: other.time, tab, search });

	// True while SvelteKit loads another entry. A change of tab is a navigation too, and keeps the entry.
	const fetching = $derived(
		navigating.to !== null &&
			(navigating.to.url.pathname !== page.url.pathname ||
				navigating.to.url.searchParams.get('on') !== page.url.searchParams.get('on'))
	);
</script>

<svelte:head><title>{entryTabTitle(name, entry.capturedAt)}</title></svelte:head>

<ArchivedPage
	{entry}
	heading={headingOf(entry, dates)}
	period={periodOf(entry, { newer: neighbours.newer, checkedAt: data.page.checkedAt })}
	src={documentHref(key, entry.number)}
	older={neighbours.older && hrefOf(neighbours.older)}
	newer={neighbours.newer && hrefOf(neighbours.newer)}
	{fetching}
	around={pagesAround(data.entries, entry)}
	{hrefOf}
	{date}
	targetHref={'target' in data && data.target !== undefined ? pageHref(data.target, { on: date }) : undefined}
/>
<SidePanel
	{entry}
	details={data.details}
	files={'files' in data ? data.files : undefined}
	canOpenFiles={'canOpenFiles' in data && data.canOpenFiles === true}
	openedFile={openedFileOf(url)}
	fileHrefOf={(id) => withFile(url, id)}
	closeFileHref={withoutFile(url)}
	linked={'linked' in data ? data.linked : undefined}
	checkedAt={data.page.checkedAt}
	{date}
	{tab}
	tabHref={(next) =>
		pageHref(key, { time: page.params.time === undefined ? undefined : entry.time, on: data.on, tab: next, search })}
	linkedHref={(other) => pageHref(other, { on: date })}
/>
