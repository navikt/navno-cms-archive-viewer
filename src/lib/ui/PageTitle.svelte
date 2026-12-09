<!--
	The title of a page, above the three panels: the breadcrumb back to the search, its name, what it is on the site now,
	Copy reference, Export as PDF, the link to the page on nav.no, and a line with its URL, its type, its language and the
	size of its history.
-->
<script lang="ts">
	import type { PageSummary, Entry } from '@navikt/navno-archive-client';
	import { languageLabel, typeLabel } from '../labels.ts';
	import { pageNameOf } from '../pageName.ts';
	import { countOf, EXPORT_TEXT, sinceOf } from '../wording.ts';
	import CopyReference from './CopyReference.svelte';
	import Icon from './Icon.svelte';
	import StatusTag from './StatusTag.svelte';

	type Props = {
		/** The page, with the type and the language of its newest version */
		page: PageSummary & { type?: string; lang?: string };
		/** The history of the page, the newest first */
		entries: Entry[];
		/**
		 * The reference of the entry that is shown, with the number of the entry. Without it, there is no Copy
		 * reference.
		 */
		reference?: { number: number; text: string; isVersion: boolean } | undefined;
		/**
		 * The first part of the breadcrumb: the search that the page was opened from, with `searchLabel()` as its text, or
		 * "Search" and the start page
		 */
		search: { label: string; href: string };
		/** The link of "Export as PDF": the URL of the entry with the dialog open. Without it and `exportOff`, no button. */
		exportHref?: string | undefined;
		/** Why "Export as PDF" is off. The button is then drawn grey, with the sentence for a screen reader. */
		exportOff?: string | undefined;
	};
	let { page, entries, reference, search, exportHref, exportOff }: Props = $props();

	const name = $derived(pageNameOf(page.title ?? page.lastSeenUrl));
	// A part that the archive doesn't have is left out with its " · "
	const size = $derived([countOf(entries.length, entries), sinceOf(entries)].filter(Boolean).join(' '));
	const facts = $derived([typeLabel(page.type), languageLabel(page.lang), size].filter(Boolean).join(' · '));
</script>

<div class="page-title">
	<nav class="breadcrumb" aria-label="Breadcrumb">
		<a href={search.href}>{search.label}</a>
		<span aria-hidden="true">/</span>
		<span class="breadcrumb-current">{name}</span>
	</nav>
	<div class="page-title-row">
		<div class="page-title-name">
			<h1>{name}</h1>
			<StatusTag {page} />
		</div>
		<div class="page-title-actions">
			{#if reference}
				<!-- Made anew for each entry, so that the box is closed and has no status when another entry is shown -->
				{#key reference.number}
					<CopyReference text={reference.text} isVersion={reference.isVersion} />
				{/key}
			{/if}
			<!-- The dialog is over the same entry, so the link keeps the focus and the scroll position. The dialog puts the
				focus back on the link when it is closed: it finds the link by its id. -->
			{#if exportHref !== undefined}
				<a class="button export-button" id="export-pdf" href={exportHref} data-sveltekit-reset="false">
					<Icon name="download" />{EXPORT_TEXT.button}
				</a>
			{:else if exportOff !== undefined}
				<span class="button button-off export-button" aria-disabled="true">
					<!-- Svelte leaves out a space at the start of an element, and the sentence would follow the label without one -->
					<Icon name="download" />{EXPORT_TEXT.button}<span class="visually-hidden">{` ${exportOff}`}</span>
				</span>
			{/if}
			{#if page.status === 'page'}
				<a class="external-link" href={page.lastSeenUrl} rel="external">
					Open on nav.no today<Icon name="external" size={16} />
				</a>
			{/if}
		</div>
	</div>
	<p class="page-title-meta"><span class="mono">{page.lastSeenUrl}</span> · {facts}</p>
</div>
