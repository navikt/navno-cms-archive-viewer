<!--
	The title of a page and its history, around the entry that is shown. SvelteKit keeps this component, and its data,
	while the entry inside it changes.
-->
<script lang="ts">
	import { page } from '$app/state';
	import { searchLabel } from '#lib/findWording.ts';
	import { dateOf } from '#lib/format.ts';
	import { isExportOpen, pageHref, tabOf, withExport, withoutExport } from '#lib/links.ts';
	import { searchHref, searchOf } from '#lib/searchUrl.ts';
	import { EXPORT_TEXT, referenceOf } from '#lib/wording.ts';
	import ExportDialog from '#lib/ui/ExportDialog.svelte';
	import History from '#lib/ui/History.svelte';
	import PageTitle from '#lib/ui/PageTitle.svelte';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();

	const tab = $derived(tabOf(page.url.searchParams.get('tab')));
	// The query string of the search that the page was opened from. Every link of the page to the same page keeps it, and
	// a link to another page doesn't.
	const search = $derived(page.url.searchParams.get('search') ?? undefined);
	// The first part of the breadcrumb. A `search` that is not a search is read as the search without words.
	const crumb = $derived.by(() => {
		if (search === undefined) return { label: 'Search', href: '/' };
		const { query } = searchOf(new URLSearchParams(search));
		return { label: searchLabel(query.text), href: searchHref(query) };
	});
	// What was typed in the field for a date and is not a date. The load function of the entry answers it with 404, and
	// the field shows it again. The field is described by the message of `+error.svelte`, which has the id
	// `entry-problem` and both sentences of `notADate()`. A time in the path wins over `on`, so `on` is not read then.
	const notADate = $derived.by(() => {
		const typed = page.params.time === undefined ? page.url.searchParams.get('on')?.trim() : undefined;
		return typed && dateOf(typed) === undefined ? typed : undefined;
	});
	// The entry that is shown. A URL that the archive has nothing for shows an error, with no entry and no reference.
	const shown = $derived(data.entries.find((entry) => entry.number === page.data.number));
	// The title of the entry that is shown: of the version, or else of the page
	const title = $derived(page.data.details?.title ?? data.page.title ?? data.page.lastSeenUrl);
	const reference = $derived(
		shown && {
			number: shown.number,
			text: referenceOf({
				name: title,
				entry: shown,
				hash: page.data.details?.hash,
				checkedAt: data.page.checkedAt,
				link: `${page.url.origin}${pageHref(data.page.key, { time: shown.time })}`,
			}),
			isVersion: shown.status === 'page',
		}
	);
	// The URL of the screen as a `URL`, which the functions of `links.ts` take. `page.url` has a read-only type.
	const url = $derived(new URL(page.url.href));
	// "Export as PDF" in the title row: a link to the dialog for a version, and off for a removal or a redirect, and when
	// the viewer has no PDF app. Without an entry, as for an error, there is no button.
	const exportButton = $derived.by(() => {
		if (shown === undefined) return {};
		if (!data.canExport) return { exportOff: EXPORT_TEXT.notSetUp };
		if (shown.status !== 'page') return { exportOff: EXPORT_TEXT.offForEntry };
		return { exportHref: withExport(url) };
	});
	// The dialog is for a version that can be exported. It reads `export` of the URL here, and no load function reads it,
	// so opening and closing the dialog loads nothing.
	const exported = $derived(
		isExportOpen(url) && data.canExport && shown?.status === 'page' ? shown : undefined
	);
</script>

<!-- The one `<main>` of the screen. An entry that could not be loaded is shown inside it, by `+error.svelte`. -->
<main class="page-view">
	<PageTitle page={data.page} entries={data.entries} {reference} search={crumb} {...exportButton} />
	<div class="panels">
		<!-- SvelteKit keeps this layout when another page is opened. The history is made anew, so that the years that were
			opened in the history of one page are not open in the history of the next. -->
		{#key data.page.key}
			<History
				entries={data.entries}
				shown={page.data.number}
				on={page.data.on ?? notADate}
				invalid={notADate !== undefined}
				describedBy={notADate === undefined ? undefined : 'entry-problem'}
				action={pageHref(data.page.key)}
				keep={{ ...(tab === 'source' ? {} : { tab }), ...(search === undefined ? {} : { search }) }}
				hrefOf={(entry) => pageHref(data.page.key, { time: entry.time, tab, search })}
				todayHref={pageHref(data.page.key, { tab, search })}
			/>
		{/key}
		{@render children()}
	</div>
</main>
<!-- Screen 7, over the version. It is outside the `<main>`, as a dialog is not part of the page. It is made anew for
	another version, so that it never has the status of the export of another. -->
{#if exported}
	{#key exported.number}
		<ExportDialog key={data.page.key} entry={exported} {title} closeHref={withoutExport(url)} />
	{/key}
{/if}
