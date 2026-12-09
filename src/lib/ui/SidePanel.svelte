<!--
	The panel on the right: where the entry that is shown comes from, the files that a version links to, and the pages
	that linked to it. Each tab is a link. A removal or a redirect has no content, so it has the Source tab only.
-->
<script lang="ts">
	import type { LinkedFile } from '../server/document.ts';
	import type { Entry } from '@navikt/navno-archive-client';
	import type { Details } from '../history.ts';
	import type { Tab } from '../links.ts';
	import FilesTab from './FilesTab.svelte';
	import LinkedTab from './LinkedTab.svelte';
	import SourceTab from './SourceTab.svelte';

	type Props = {
		entry: Entry;
		/** What the archive has about the version. A removal or a redirect has none. */
		details?: Details | undefined;
		/** The files that the version links to, with their records. They are fetched when the Files tab is open. */
		files?: LinkedFile[] | undefined;
		/** Whether the viewer has the bytes of the files, so that a file can be opened, previewed and downloaded */
		canOpenFiles?: boolean;
		/** The id of the file that is opened in the Files tab, if any */
		openedFile?: string | undefined;
		/** Returns the URL that shows the same entry with a file opened in the Files tab */
		fileHrefOf: (id: string) => string;
		/** The URL that shows the same entry with no file opened */
		closeFileHref: string;
		/**
		 * How many pages linked to the page on the date, and the first of them when the Linked from tab is open. A
		 * removal or a redirect has none.
		 */
		linked?: { count: number; pages?: { key: string; url: string; title?: string; since: string; unbroken: boolean }[] } | undefined;
		/** When the page was last compared with the site */
		checkedAt: string;
		/** The date that the screen shows, as yyyy-mm-dd */
		date: string;
		tab: Tab;
		/** Returns the URL that shows the same entry with a tab open */
		tabHref: (tab: Tab) => string;
		/** Returns the URL that shows another page on the date */
		linkedHref: (key: string) => string;
	};
	let {
		entry,
		details,
		files,
		canOpenFiles = false,
		openedFile,
		fileHrefOf,
		closeFileHref,
		linked,
		checkedAt,
		date,
		tab,
		tabHref,
		linkedHref,
	}: Props = $props();

	const isVersion = $derived(entry.status === 'page');
	// A removal or a redirect shows its source, whatever tab the URL has
	const open = $derived(isVersion ? tab : 'source');
	const about = $derived(isVersion ? 'About this version' : 'About this entry');
</script>

<section class="panel" aria-label={isVersion ? 'This version' : 'This entry'}>
	<!-- A tab keeps the focus and the scroll position: see `data-sveltekit-reset` in History.svelte -->
	<nav class="tabs" aria-label={about}>
		<a href={tabHref('source')} data-sveltekit-reset="false" aria-current={open === 'source' ? 'page' : undefined}>Source</a>
		{#if isVersion}
			<a href={tabHref('files')} data-sveltekit-reset="false" aria-current={open === 'files' ? 'page' : undefined}>
				Files ({details?.files.length ?? 0})
			</a>
			<a href={tabHref('linked')} data-sveltekit-reset="false" aria-current={open === 'linked' ? 'page' : undefined}>
				Linked from ({linked?.count ?? 0})
			</a>
		{/if}
	</nav>

	{#if open === 'files'}
		<div class="side-rows">
			{#if files}
				<FilesTab {files} {canOpenFiles} opened={openedFile} hrefOf={fileHrefOf} closeHref={closeFileHref} />
			{/if}
		</div>
	{:else if open === 'linked'}
		<div class="side-rows">
			{#if linked?.pages}
				<LinkedTab count={linked.count} pages={linked.pages} {date} hrefOf={linkedHref} />
			{/if}
		</div>
	{:else}
		<div class="side-body">
			<SourceTab {entry} {details} {checkedAt} />
		</div>
	{/if}
</section>
